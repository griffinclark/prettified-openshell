package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"

	"github.com/ai-openshell/console/backend/pkg/models"
	"github.com/ai-openshell/console/backend/pkg/services"
)

func listFiles(t *testing.T, run func(command []string) (*openshell.ExecResult, error), query string) *httptest.ResponseRecorder {
	t.Helper()
	sdk := &mockSDK{}
	sdk.exec.streamFn = func(_ context.Context, _, _ string, command []string, opts ...openshell.ExecOptions) (openshell.ExecStream, error) {
		// Those files are the agent's to write.
		if len(opts) != 1 || !opts[0].NoLoginShell {
			t.Errorf("options = %+v, want none of the sandbox's startup files", opts)
		}
		result, err := run(command)
		if err != nil {
			return nil, err
		}
		return &fakeExecStream{chunks: []openshell.ExecChunk{stdoutChunk(string(result.Stdout))}, exitCode: result.ExitCode}, nil
	}
	h := NewFilesHandler(nil, services.NewExecService(sdk.Exec()), nil, FilesHandlerConfig{ExecTimeout: 5})
	r := chi.NewRouter()
	r.Get("/workspaces/{workspace}/sandboxes/{name}/files/list", h.ListFiles)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/workspaces/default/sandboxes/agent/files/list"+query, http.NoBody))
	return rec
}

func TestListFiles_Parses(t *testing.T) {
	stdout := "/sandbox/app\n" +
		"directory|4096|1798513330|./src\n" +
		"regular file|1200|1798513331|./read me|v2.md\n" +
		"regular empty file|0|1798513332|./.env\n" +
		"symbolic link|7|1798513333|./latest\n" +
		"garbage\n"
	var asked []string
	rec := listFiles(t, func(command []string) (*openshell.ExecResult, error) {
		asked = command
		return &openshell.ExecResult{Stdout: []byte(stdout)}, nil
	}, "?path=/sandbox/app")
	var got models.FileList
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("%d %s", rec.Code, rec.Body.String())
	}
	want := models.FileList{Path: "/sandbox/app", Entries: []models.FileEntry{
		{Name: "src", Kind: "directory", Size: 4096, ModifiedAtMs: 1798513330000},
		{Name: ".env", Kind: "file", ModifiedAtMs: 1798513332000},
		{Name: "latest", Kind: "link", Size: 7, ModifiedAtMs: 1798513333000},
		{Name: "read me|v2.md", Kind: "file", Size: 1200, ModifiedAtMs: 1798513331000},
	}}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("list =\n%+v\nwant\n%+v", got, want)
	}
	// The path is an argument, never part of the script.
	if asked[4] != "/sandbox/app" || strings.Contains(asked[2], "/sandbox/app") {
		t.Errorf("command = %q", asked)
	}
}

// The script itself, in a real shell.
func TestListFiles_InAShell(t *testing.T) {
	if exec.Command("sh", "-c", "stat -c %F /").Run() != nil {
		t.Skip("this machine's stat is not the one of a Linux image")
	}
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "-rf $(x)"), []byte("abc"), 0o600); err != nil {
		t.Fatal(err)
	}
	rec := listFiles(t, func(command []string) (*openshell.ExecResult, error) {
		out, err := exec.Command(command[0], command[1:]...).Output() //nolint:gosec // G204: the handler's own script
		return &openshell.ExecResult{Stdout: out}, err
	}, "?path="+dir)
	if !strings.Contains(rec.Body.String(), `"name":"-rf $(x)"`) {
		t.Errorf("%d %s", rec.Code, rec.Body.String())
	}
}

func TestListFiles_Refusals(t *testing.T) {
	never := func([]string) (*openshell.ExecResult, error) {
		t.Error("the sandbox was asked")
		return &openshell.ExecResult{}, nil
	}
	for _, path := range []string{"relative", "/a/../b"} {
		if rec := listFiles(t, never, "?path="+path); rec.Code != http.StatusBadRequest {
			t.Errorf("path %q = %d, want 400", path, rec.Code)
		}
	}
	missing := func([]string) (*openshell.ExecResult, error) { return &openshell.ExecResult{ExitCode: 3}, nil }
	if rec := listFiles(t, missing, "?path=/gone"); rec.Code != http.StatusNotFound {
		t.Errorf("a missing folder = %d, want 404", rec.Code)
	}
	bare := func([]string) (*openshell.ExecResult, error) { return &openshell.ExecResult{ExitCode: 127}, nil }
	if rec := listFiles(t, bare, ""); rec.Code != http.StatusBadGateway {
		t.Errorf("an image without the tools = %d, want 502", rec.Code)
	}
}

// endlessStream is a sandbox whose sh was replaced by something that talks on.
type endlessStream struct {
	fakeExecStream
	sent int
}

func (s *endlessStream) Next() (*openshell.ExecChunk, error) {
	if s.sent += 64 << 10; s.sent > 64<<20 {
		return nil, errors.New("read without end")
	}
	chunk := stdoutChunk(strings.Repeat("x", 64<<10))
	return &chunk, nil
}

func TestListFiles_AnAnswerWithoutEnd(t *testing.T) {
	stream := &endlessStream{}
	sdk := &mockSDK{}
	sdk.exec.streamFn = func(context.Context, string, string, []string, ...openshell.ExecOptions) (openshell.ExecStream, error) {
		return stream, nil
	}
	h := NewFilesHandler(nil, services.NewExecService(sdk.Exec()), nil, FilesHandlerConfig{ExecTimeout: 5})
	rec := httptest.NewRecorder()
	h.ListFiles(rec, httptest.NewRequest(http.MethodGet, "/", http.NoBody))
	if rec.Code != http.StatusBadGateway || stream.sent > 2*maxListOutput || !stream.isClosed() {
		t.Errorf("%d after %d bytes, closed %v", rec.Code, stream.sent, stream.isClosed())
	}
}

// The script's own refusals, in a real shell.
func TestListFiles_WhatCannotBeListedIsNotEmpty(t *testing.T) {
	dir := t.TempDir()
	run := func(path, folder string) int {
		command := exec.Command("/bin/sh", "-c", listScript, "sh", folder, "10")
		command.Env = []string{"PATH=" + path}
		_ = command.Run()
		return command.ProcessState.ExitCode()
	}
	if code := run("/nowhere", dir); code == 0 || code == noSuchFolder {
		t.Errorf("without find and stat = %d, want a failure of its own", code)
	}
	if os.Getuid() == 0 {
		t.Skip("root can read every folder")
	}
	if err := os.Chmod(dir, 0o300); err != nil { //nolint:gosec // G302: a folder that can be entered and not read
		t.Fatal(err)
	}
	if code := run(os.Getenv("PATH"), dir); code != noSuchFolder {
		t.Errorf("a folder that cannot be read = %d, want %d", code, noSuchFolder)
	}
}
