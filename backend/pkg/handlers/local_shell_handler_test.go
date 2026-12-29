//go:build !windows

package handlers

import (
	"net/http"
	"net/http/httptest"
	"os"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func dialShell(t *testing.T, h *LocalShellHandler) (*websocket.Conn, *http.Response, error) {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(h.Terminal))
	t.Cleanup(server.Close)
	return websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL, "http")+"?cols=91&rows=17", nil)
}

// readUntil collects terminal output until it holds want.
func readUntil(t *testing.T, ws *websocket.Conn, want string) string {
	t.Helper()
	_ = ws.SetReadDeadline(time.Now().Add(10 * time.Second))
	var output strings.Builder
	for !strings.Contains(output.String(), want) {
		_, data, err := ws.ReadMessage()
		if err != nil {
			t.Fatalf("waiting for %q: %v after %q", want, err, output.String())
		}
		output.Write(data)
	}
	return output.String()
}

func send(t *testing.T, ws *websocket.Conn, line string) {
	t.Helper()
	if err := ws.WriteMessage(websocket.BinaryMessage, []byte(line)); err != nil {
		t.Fatal(err)
	}
}

func testShell() *LocalShellHandler {
	h := NewLocalShellHandler("lab")
	h.shell = "/bin/sh"
	return h
}

func TestLocalShell_OffUntilAllowed(t *testing.T) {
	h := testShell()
	_, res, err := dialShell(t, h)
	if err == nil || res == nil || res.StatusCode != http.StatusForbidden {
		t.Fatalf("dial = %v, %v, want 403", res, err)
	}
	_ = res.Body.Close()

	rec := httptest.NewRecorder()
	h.GetStatus(rec, httptest.NewRequest(http.MethodGet, "/", http.NoBody))
	if got := strings.TrimSpace(rec.Body.String()); got != `{"allowed":false}` {
		t.Errorf("status = %s", got)
	}
}

func TestLocalShell_RunsAShellOfThisSize(t *testing.T) {
	h := testShell()
	h.Allow(true)
	ws, _, err := dialShell(t, h)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = ws.Close() }()

	home, err := os.UserHomeDir()
	if err != nil {
		t.Fatal(err)
	}
	send(t, ws, "stty size; echo gateway=$OPENSHELL_GATEWAY; echo home=$PWD\n")
	output := readUntil(t, ws, "home="+home)
	for _, want := range []string{"17 91", "gateway=lab"} {
		if !strings.Contains(output, want) {
			t.Errorf("output = %q, want %q in it", output, want)
		}
	}

	if err := ws.WriteMessage(websocket.TextMessage, []byte(`{"type":"resize","cols":120,"rows":40}`)); err != nil {
		t.Fatal(err)
	}
	send(t, ws, "stty size\n")
	readUntil(t, ws, "40 120")

	send(t, ws, "exit 3\n")
	_ = ws.SetReadDeadline(time.Now().Add(10 * time.Second))
	for {
		if _, _, err = ws.ReadMessage(); err != nil {
			break
		}
	}
	if !websocket.IsCloseError(err, websocket.CloseNormalClosure) || !strings.HasSuffix(err.Error(), "3") {
		t.Errorf("close = %v, want a normal one with exit code 3", err)
	}
}

// childPID is what startChild's process prints, whole.
var childPID = regexp.MustCompile(`child=(\d+)=`)

// startChild runs something in the shell that outlives a polite request to
// stop, and returns its process id.
func startChild(t *testing.T, ws *websocket.Conn) int {
	t.Helper()
	send(t, ws, "sh -c 'trap \"\" HUP; echo child=$$=; while :; do sleep 1; done'\n")
	output := ""
	for {
		output += readUntil(t, ws, "=")
		if found := childPID.FindStringSubmatch(output); found != nil {
			pid, err := strconv.Atoi(found[1])
			if err != nil {
				t.Fatal(err)
			}
			return pid
		}
	}
}

func waitGone(t *testing.T, pid int) {
	t.Helper()
	for range 100 {
		if syscall.Kill(pid, 0) != nil {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
	t.Errorf("process %d is still running", pid)
	_ = syscall.Kill(pid, syscall.SIGKILL)
}

func TestLocalShell_NothingIsLeftRunning(t *testing.T) {
	for name, end := range map[string]func(*LocalShellHandler, *websocket.Conn){
		"the tab is closed":       func(_ *LocalShellHandler, ws *websocket.Conn) { _ = ws.Close() },
		"the shell is disallowed": func(h *LocalShellHandler, _ *websocket.Conn) { h.Allow(false) },
	} {
		t.Run(name, func(t *testing.T) {
			h := testShell()
			h.Allow(true)
			ws, _, err := dialShell(t, h)
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = ws.Close() }()
			pid := startChild(t, ws)
			end(h, ws)
			waitGone(t, pid)
		})
	}
}

// Something that does not read what is typed must not keep the shell alive.
func TestLocalShell_EndsWithItsTabWhenItTakesNoInput(t *testing.T) {
	h := testShell()
	h.Allow(true)
	ws, _, err := dialShell(t, h)
	if err != nil {
		t.Fatal(err)
	}
	send(t, ws, "sh -c 'stty raw; echo child=$$=; sleep 60'\n")
	output := ""
	for childPID.FindStringSubmatch(output) == nil {
		output += readUntil(t, ws, "=")
	}
	pid, _ := strconv.Atoi(childPID.FindStringSubmatch(output)[1])
	for range 20 {
		send(t, ws, strings.Repeat("x\n", 5000))
	}
	time.Sleep(300 * time.Millisecond)
	_ = ws.Close()
	waitGone(t, pid)
}

// The server ends right after Stop, and nothing of it is left to end a
// program that does not go by itself.
func TestLocalShell_StopWaitsForTheLastProgram(t *testing.T) {
	h := testShell()
	h.Allow(true)
	ws, _, err := dialShell(t, h)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = ws.Close() }()
	pid := startChild(t, ws)
	h.Stop()
	if syscall.Kill(pid, 0) == nil {
		t.Errorf("process %d is still running", pid)
		_ = syscall.Kill(pid, syscall.SIGKILL)
	}
	if h.lifetime() != nil {
		t.Error("a stopped handler still allows shells")
	}
}
