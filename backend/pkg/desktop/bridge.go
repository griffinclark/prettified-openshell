package desktop

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"sync"
	"time"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"

	"github.com/ai-openshell/console/backend/pkg/live"
)

const (
	denyTimeout = 15 * time.Second
	// maxLine is more than any message of the app needs. A longer one is
	// skipped.
	maxLine = 64 << 10
)

// Feed is where snapshots come from; live.Hub is one.
type Feed interface {
	Subscribe(ctx context.Context) <-chan live.Snapshot
}

// Denier refuses a request; the policy service is one.
type Denier interface {
	RejectDraftChunk(ctx context.Context, workspace, sandbox, id, reason string) error
}

// Shell can be allowed and stopped; handlers.LocalShellHandler is one.
type Shell interface {
	Allow(on bool)
}

// Bridge is the server's end of the line to the Mac app: one JSON object per
// line, in both directions. Only the program that started the server holds
// the other end, so nothing on it needs a password.
//
// The app can deny over it and not allow. An Allow is given in the window,
// where what it would open is on screen.
type Bridge struct {
	In     io.Reader
	Out    io.Writer
	Feed   Feed
	Denier Denier
	Shell  Shell
	// Open makes the address that opens the window, good for one use.
	Open  func() string
	Place string

	mu sync.Mutex
}

type message struct {
	Type      string `json:"type"`
	ID        string `json:"id"`
	Workspace string `json:"workspace"`
	Sandbox   string `json:"sandbox"`
	RequestID string `json:"requestId"`
	Reason    string `json:"reason"`
	Allowed   bool   `json:"allowed"`
}

type ready struct {
	Type string `json:"type"`
	URL  string `json:"url"`
}

type result struct {
	Type    string `json:"type"`
	ID      string `json:"id"`
	Message string `json:"message,omitempty"`
	OK      bool   `json:"ok"`
}

// Run serves the line until the app closes its end, or ctx ends.
func (b *Bridge) Run(ctx context.Context) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	b.send(ready{Type: "ready", URL: b.Open()})
	go b.tell(ctx)

	ended := make(chan error, 1)
	go func() { ended <- b.listen(ctx) }()
	select {
	case err := <-ended:
		return err
	case <-ctx.Done():
		return nil
	}
}

func (b *Bridge) send(v any) {
	line, err := json.Marshal(v)
	if err != nil {
		slog.Error("a message to the app could not be written", "error", err)
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	if _, err := b.Out.Write(append(line, '\n')); err != nil {
		slog.Error("the app does not answer", "error", err)
	}
}

// tell sends what changes to the app.
func (b *Bridge) tell(ctx context.Context) {
	alerter := live.NewAlerter(b.Place)
	snapshots := b.Feed.Subscribe(ctx)
	var newest live.Snapshot
	for {
		var due <-chan time.Time
		if wake := alerter.NextWake(); !wake.IsZero() {
			due = time.After(time.Until(wake))
		}
		select {
		case <-ctx.Done():
			return
		case snapshot, open := <-snapshots:
			if !open {
				return
			}
			newest = snapshot
		case <-due:
		}
		for _, event := range alerter.Observe(time.Now(), newest) {
			b.send(event)
		}
	}
}

// listen does what the app says.
func (b *Bridge) listen(ctx context.Context) error {
	lines := bufio.NewReaderSize(b.In, maxLine)
	for {
		line, tooLong, err := readLine(lines)
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return err
		}
		var m message
		if tooLong || json.Unmarshal(line, &m) != nil {
			slog.Warn("a message from the app was not understood")
			continue
		}
		switch m.Type {
		case "deny":
			// On its own: a gateway that does not answer must not keep the
			// next message waiting.
			go b.deny(ctx, m)
		case "shell":
			b.Shell.Allow(m.Allowed)
		default:
			slog.Warn("a message from the app was not understood")
		}
	}
}

// readLine reads one line, and skips to the end of one that is too long.
func readLine(r *bufio.Reader) (line []byte, tooLong bool, err error) {
	line, more, err := r.ReadLine()
	for more && err == nil {
		tooLong = true
		_, more, err = r.ReadLine()
	}
	return line, tooLong, err
}

func (b *Bridge) deny(ctx context.Context, m message) {
	ctx, cancel := context.WithTimeout(ctx, denyTimeout)
	defer cancel()
	answer := result{Type: "result", ID: m.ID, OK: true}
	if err := b.Denier.RejectDraftChunk(ctx, m.Workspace, m.Sandbox, m.RequestID, m.Reason); err != nil {
		slog.Error("a denial from an alert failed", "error", err)
		answer.OK = false
		answer.Message = "OpenShell did not take the answer. Open the app to try again."
		if openshell.IsNotFound(err) || openshell.IsConflict(err) {
			answer.Message = "It was already answered, or its sandbox is gone."
		}
	}
	b.send(answer)
}
