package main

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/cookiejar"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// takenPort is a port of this machine and the listener that holds it.
func takenPort(t *testing.T) (string, net.Listener) {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	return portOf(t, listener), listener
}

func portOf(t *testing.T, listener net.Listener) string {
	t.Helper()
	host, port, err := net.SplitHostPort(listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	if host != "127.0.0.1" {
		t.Errorf("listens on %s, want this machine only", host)
	}
	return port
}

func TestListenLocal_UsesThePreferredPort(t *testing.T) {
	want, holder := takenPort(t)
	_ = holder.Close()
	listener, err := listenLocal(want)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = listener.Close() }()
	if got := portOf(t, listener); got != want {
		t.Errorf("port = %s, want %s", got, want)
	}
}

func TestListenLocal_FallsBackWhenThePortIsTaken(t *testing.T) {
	taken, _ := takenPort(t)
	listener, err := listenLocal(taken)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = listener.Close() }()
	if got := portOf(t, listener); got == taken {
		t.Errorf("port = %s, which another program holds", got)
	}
}

// The server as the Mac app runs it: a process with a pipe at each end.
func TestDesktopMode_EndToEnd(t *testing.T) {
	if testing.Short() {
		t.Skip("builds the server")
	}
	binary := filepath.Join(t.TempDir(), "server")
	if out, err := exec.Command("go", "build", "-o", binary, ".").CombinedOutput(); err != nil { //nolint:gosec // G204: fixed arguments
		t.Fatalf("build: %v\n%s", err, out)
	}
	static := t.TempDir()
	if err := os.WriteFile(filepath.Join(static, "index.html"), []byte("the app"), 0o600); err != nil {
		t.Fatal(err)
	}

	config := t.TempDir()
	lab := filepath.Join(config, "openshell", "gateways", "lab")
	if err := os.MkdirAll(lab, 0o700); err != nil {
		t.Fatal(err)
	}
	// Nothing listens there: the app must open and say so.
	metadata := `{"gateway_endpoint":"http://127.0.0.1:1","auth_mode":"plaintext"}`
	if err := os.WriteFile(filepath.Join(lab, "metadata.json"), []byte(metadata), 0o600); err != nil {
		t.Fatal(err)
	}

	start := func(active string) (*exec.Cmd, io.WriteCloser, *bufio.Reader, *bytes.Buffer) {
		if err := os.WriteFile(filepath.Join(config, "openshell", "active_gateway"), []byte(active), 0o600); err != nil {
			t.Fatal(err)
		}
		cmd := exec.Command(binary, "-desktop", "-static-dir", static) //nolint:gosec // G204: the server just built
		cmd.Env = append(os.Environ(), "XDG_CONFIG_HOME="+config, "OPENSHELL_GATEWAY=", "OPENSHELL_GATEWAY_URL=", "AUTH_DISABLED=false")
		var logs bytes.Buffer
		cmd.Stderr = &logs
		in, err := cmd.StdinPipe()
		if err != nil {
			t.Fatal(err)
		}
		out, err := cmd.StdoutPipe()
		if err != nil {
			t.Fatal(err)
		}
		if err := cmd.Start(); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = cmd.Process.Kill() })
		return cmd, in, bufio.NewReader(out), &logs
	}
	read := func(out *bufio.Reader) map[string]any {
		t.Helper()
		line, err := out.ReadBytes('\n')
		if err != nil {
			t.Fatalf("the server said nothing: %v", err)
		}
		var message map[string]any
		if err := json.Unmarshal(line, &message); err != nil {
			t.Fatalf("not a JSON line: %q", line)
		}
		return message
	}

	t.Run("opens its window and ends with the app", func(t *testing.T) {
		cmd, in, out, _ := start("lab")
		ready := read(out)
		address, isText := ready["url"].(string)
		if ready["type"] != "ready" || !isText || !strings.HasPrefix(address, "http://127.0.0.1:") {
			t.Fatalf("first message = %v", ready)
		}
		jar, err := cookiejar.New(nil)
		if err != nil {
			t.Fatal(err)
		}
		browser := &http.Client{Jar: jar, Timeout: 10 * time.Second}
		res, err := browser.Get(address)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(res.Body)
		_ = res.Body.Close()
		if res.StatusCode != http.StatusOK || string(body) != "the app" {
			t.Errorf("the window got %d %q", res.StatusCode, body)
		}
		if res, err = http.Get(address); err != nil { //nolint:gosec // G107: the server's own address
			t.Fatal(err)
		}
		_ = res.Body.Close()
		if res.StatusCode != http.StatusUnauthorized {
			t.Errorf("the same address again = %d, want 401", res.StatusCode)
		}

		if status := read(out); status["type"] != "status" || status["connected"] != false || status["error"] != "OpenShell gateway is unreachable" {
			t.Errorf("status = %v", status)
		}

		_ = in.Close()
		// Everything on the line is for the app: a log would break it.
		rest, _ := io.ReadAll(out)
		for line := range strings.Lines(string(rest)) {
			if !json.Valid([]byte(line)) {
				t.Errorf("on the line to the app: %q", line)
			}
		}
		ended := make(chan error, 1)
		go func() { ended <- cmd.Wait() }()
		select {
		case err := <-ended:
			if err != nil {
				t.Errorf("ended with %v", err)
			}
		case <-time.After(5 * time.Second):
			t.Error("still running after the app ended")
		}
	})

	t.Run("says why it cannot start", func(t *testing.T) {
		cmd, _, out, _ := start("gone")
		if got := read(out); got["type"] != "failed" || got["message"] != `the openshell CLI knows no gateway called "gone"` {
			t.Errorf("message = %v", got)
		}
		if cmd.Wait() == nil {
			t.Error("ended as if all was well")
		}
	})
}
