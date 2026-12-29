package handlers

import (
	"cmp"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"

	"github.com/ai-openshell/console/backend/pkg/apiutils"
	"github.com/ai-openshell/console/backend/pkg/models"
)

const (
	// maxListedFiles bounds the answer for a folder of thousands.
	maxListedFiles = 500
	// maxListOutput is more than so many entries need.
	maxListOutput = 1 << 20
	// noSuchFolder is the script's exit code for a folder it cannot enter.
	noSuchFolder = 3
)

// listScript prints the folder's path, then one line per entry: kind, size,
// time of change and name. It needs only what the smallest images have, and
// fails when even that is missing: a pipe ends as its last command does. Only
// opening the folder tells whether it can be read, since the sandbox's own
// rules (Landlock) are not in its permissions. $1 is the folder; without one
// it lists where the sandbox's commands start.
const listScript = `command -v ls >/dev/null && command -v find >/dev/null && command -v stat >/dev/null || exit 4
if [ -n "$1" ]; then cd -- "$1" 2>/dev/null || exit 3; fi
ls >/dev/null 2>&1 || exit 3
pwd
find . -mindepth 1 -maxdepth 1 -exec stat -c '%F|%s|%Y|%n' {} + | head -n "$2"`

// ListFiles lists a folder of the sandbox. Query params: path, an absolute
// one; without it, the folder where the sandbox's commands start.
func (h *FilesHandler) ListFiles(w http.ResponseWriter, r *http.Request) {
	folder := r.URL.Query().Get("path")
	if folder != "" && !validateFilePath(folder) {
		apiutils.WriteError(w, http.StatusBadRequest, apiutils.InvalidPath, "path must be an absolute path without traversal")
		return
	}
	ctx, cancel := h.execContext(r.Context())
	defer cancel()
	command := []string{"sh", "-c", listScript, "sh", folder, strconv.Itoa(maxListedFiles + 1)}
	options := transferOptions()
	// What the agent wrote into its startup files is not part of the list.
	options.NoLoginShell = true
	stream, err := h.execSvc.Stream(ctx, r.PathValue("workspace"), r.PathValue("name"), command, options)
	if err != nil {
		apiutils.WriteSDKError(w, err)
		return
	}
	defer func() { _ = stream.Close() }()
	var output strings.Builder
	for {
		chunk, nextErr := stream.Next()
		if errors.Is(nextErr, io.EOF) {
			break
		}
		if nextErr != nil {
			apiutils.WriteSDKError(w, nextErr)
			return
		}
		if chunk.Stream != openshell.StreamStdout {
			continue
		}
		output.Write(chunk.Data)
		if output.Len() > maxListOutput {
			apiutils.WriteError(w, http.StatusBadGateway, apiutils.Internal, "the sandbox answered with more than a list of files")
			return
		}
	}
	exitCode, err := stream.ExitCode()
	if err != nil {
		apiutils.WriteSDKError(w, err)
		return
	}
	switch exitCode {
	case 0:
		apiutils.WriteJSON(w, http.StatusOK, parseFileList(output.String()))
	case noSuchFolder:
		apiutils.WriteError(w, http.StatusNotFound, apiutils.NotFound, "there is no such folder in the sandbox, or its user cannot open it")
	default:
		slog.Warn("a folder could not be listed", "exitCode", exitCode)
		apiutils.WriteError(w, http.StatusBadGateway, apiutils.Internal, "this sandbox's image has no tools to list files with")
	}
}

func parseFileList(output string) models.FileList {
	folder, rest, _ := strings.Cut(output, "\n")
	list := models.FileList{Path: folder, Entries: []models.FileEntry{}}
	for line := range strings.Lines(rest) {
		fields := strings.SplitN(strings.TrimSuffix(line, "\n"), "|", 4)
		// A name with a line break in it spills over; that line is no entry.
		if len(fields) != 4 {
			continue
		}
		size, sizeErr := strconv.ParseInt(fields[1], 10, 64)
		changed, timeErr := strconv.ParseInt(fields[2], 10, 64)
		if sizeErr != nil || timeErr != nil {
			continue
		}
		if len(list.Entries) == maxListedFiles {
			list.Truncated = true
			break
		}
		list.Entries = append(list.Entries, models.FileEntry{
			Name: strings.TrimPrefix(fields[3], "./"), Kind: fileKind(fields[0]), Size: size, ModifiedAtMs: changed * 1000,
		})
	}
	slices.SortFunc(list.Entries, func(a, b models.FileEntry) int {
		if a.Kind != b.Kind && (a.Kind == "directory" || b.Kind == "directory") {
			if a.Kind == "directory" {
				return -1
			}
			return 1
		}
		return cmp.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
	})
	return list
}

func fileKind(described string) string {
	switch described {
	case "directory":
		return "directory"
	case "symbolic link":
		return "link"
	case "regular file", "regular empty file":
		return "file"
	default:
		return "other"
	}
}
