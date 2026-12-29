package handlers

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/exec"
	"sync"
	"syscall"
	"time"

	"github.com/creack/pty"
	"github.com/gorilla/websocket"

	"github.com/ai-openshell/console/backend/pkg/apiutils"
)

// shellGrace is how long a shell's programs get to end when their terminal is
// closed.
const shellGrace = time.Second

// shellPoll is how often they are looked at meanwhile.
const shellPoll = 20 * time.Millisecond

// LocalShellHandler opens a shell on the machine the server runs on, as the
// user who runs it (ADR 0006). It is mounted only when the Mac app started the
// server, and refuses until the user allowed it in the app: what is typed
// there is outside every sandbox.
type LocalShellHandler struct {
	// allowed is non-nil while shells may be opened. Ending it closes the open
	// ones.
	allowed context.Context //nolint:containedctx // the lifetime of what Allow allows
	revoke  context.CancelFunc
	shell   string
	gateway string
	// open counts the shells that have not ended with all they started.
	open sync.WaitGroup
	mu   sync.Mutex
}

// NewLocalShellHandler makes a handler whose shells use the named gateway for
// the openshell CLI.
func NewLocalShellHandler(gateway string) *LocalShellHandler {
	shell := os.Getenv("SHELL")
	if shell == "" {
		shell = "/bin/zsh"
	}
	return &LocalShellHandler{shell: shell, gateway: gateway}
}

// Allow says whether shells may be opened. Taking it back ends the open ones.
func (h *LocalShellHandler) Allow(on bool) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if on == (h.allowed != nil) {
		return
	}
	if !on {
		h.revoke()
		h.allowed, h.revoke = nil, nil
		return
	}
	h.allowed, h.revoke = context.WithCancel(context.Background())
}

// Stop takes back what Allow gave and returns once nothing runs any more. After
// it the server can end: what does not go by itself has been killed.
func (h *LocalShellHandler) Stop() {
	h.Allow(false)
	h.open.Wait()
}

// begin counts a shell that is about to open, unless none may. The caller
// says with open.Done when it has ended.
func (h *LocalShellHandler) begin() context.Context {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.allowed != nil {
		h.open.Add(1)
	}
	return h.allowed
}

func (h *LocalShellHandler) lifetime() context.Context {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.allowed
}

// GetStatus says whether a shell can be opened.
func (h *LocalShellHandler) GetStatus(w http.ResponseWriter, _ *http.Request) {
	apiutils.WriteJSON(w, http.StatusOK, map[string]bool{"allowed": h.lifetime() != nil})
}

// Terminal runs the user's shell over a WebSocket, with the frames of a
// sandbox's terminal.
func (h *LocalShellHandler) Terminal(w http.ResponseWriter, r *http.Request) {
	allowed := h.begin()
	if allowed == nil {
		apiutils.WriteError(w, http.StatusForbidden, apiutils.PermissionDenied, "a shell on this Mac is not allowed yet")
		return
	}
	defer h.open.Done()
	cols, rows := parseDimensions(r)
	upgrader := websocket.Upgrader{CheckOrigin: checkWebSocketOrigin}
	ws, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		slog.Error("websocket upgrade failed", "error", err)
		return
	}
	defer func() { _ = ws.Close() }()

	session, err := startLocalShell(h.shell, h.gateway, cols, rows)
	if err != nil {
		slog.Error("the local shell did not start", "error", err)
		_ = ws.WriteMessage(websocket.CloseMessage,
			websocket.FormatCloseMessage(websocket.CloseInternalServerErr, "the shell did not start"))
		return
	}
	defer func() {
		_ = session.Close()
		<-session.gone
	}()
	stop := context.AfterFunc(allowed, func() {
		_ = session.Close()
		_ = ws.Close()
	})
	defer stop()

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	relayTerminal(ctx, cancel, ws, session)
}

// localShell is a shell on a pseudo-terminal, as an InteractiveSession.
type localShell struct {
	terminal *os.File
	command  *exec.Cmd
	exited   chan struct{}
	// gone closes once Close has ended everything on the terminal.
	gone    chan struct{}
	closing sync.Once
}

func startLocalShell(shell, gateway string, cols, rows uint32) (*localShell, error) {
	command := exec.Command(shell, "-l") //nolint:gosec // G204: the user's own shell
	command.Env = append(os.Environ(), "TERM=xterm-256color", "COLORTERM=truecolor", "TERM_PROGRAM=prettified-openshell")
	if gateway != "" {
		command.Env = append(command.Env, "OPENSHELL_GATEWAY="+gateway)
	}
	if home, err := os.UserHomeDir(); err == nil {
		command.Dir = home
	}
	terminal, err := pty.StartWithSize(command, windowSize(cols, rows))
	if err != nil {
		return nil, err
	}
	s := &localShell{terminal: terminal, command: command, exited: make(chan struct{}), gone: make(chan struct{})}
	go func() {
		// The exit status is read from the command's state.
		_ = command.Wait()
		close(s.exited)
	}()
	return s, nil
}

func windowSize(cols, rows uint32) *pty.Winsize {
	const most = 1<<16 - 1
	return &pty.Winsize{Cols: uint16(min(cols, most)), Rows: uint16(min(rows, most))} //nolint:gosec // G115: bounded
}

func (s *localShell) Read(p []byte) (int, error)  { return s.terminal.Read(p) }
func (s *localShell) Write(p []byte) (int, error) { return s.terminal.Write(p) }

func (s *localShell) Resize(cols, rows uint32) error {
	return pty.Setsize(s.terminal, windowSize(cols, rows))
}

// ExitCode waits for the shell to end.
func (s *localShell) ExitCode() (int, error) {
	select {
	case <-s.exited:
		return s.command.ProcessState.ExitCode(), nil
	case <-time.After(shellGrace):
		return 0, errors.New("the shell has not ended")
	}
}

// Close ends the shell and everything started from it that is still on its
// terminal.
func (s *localShell) Close() error {
	s.closing.Do(func() {
		foreground := foregroundGroup(s.terminal)
		groups := []int{s.command.Process.Pid}
		if foreground > 0 && foreground != groups[0] {
			groups = append(groups, foreground)
		}
		signalAll(groups, syscall.SIGHUP)
		// Closing the terminal hangs up whatever is left on it.
		_ = s.terminal.Close()
		go func() {
			defer close(s.gone)
			if !endWithin(groups, shellGrace) {
				signalAll(groups, syscall.SIGKILL)
				endWithin(groups, shellGrace)
			}
		}()
	})
	return nil
}
