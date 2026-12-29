package desktop

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"testing"
	"time"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"

	"github.com/ai-openshell/console/backend/pkg/live"
)

type fakeFeed chan live.Snapshot

func (f fakeFeed) Subscribe(context.Context) <-chan live.Snapshot { return f }

type denial struct{ workspace, sandbox, id, reason string }

type fakeDenier struct {
	denied chan denial
	err    error
}

func (d fakeDenier) RejectDraftChunk(_ context.Context, workspace, sandbox, id, reason string) error {
	d.denied <- denial{workspace, sandbox, id, reason}
	return d.err
}

type fakeShell struct{ allowed chan bool }

func (s fakeShell) Allow(on bool) { s.allowed <- on }

// app is the Mac app's end of the pipe.
type app struct {
	t     *testing.T
	in    *io.PipeWriter
	lines chan string
	feed  fakeFeed
	deny  fakeDenier
	shell fakeShell
	done  chan error
}

func startBridge(t *testing.T, denyErr error) *app {
	t.Helper()
	inR, inW := io.Pipe()
	outR, outW := io.Pipe()
	a := &app{
		t: t, in: inW, lines: make(chan string, 100), feed: make(fakeFeed, 1), done: make(chan error, 1),
		deny: fakeDenier{denied: make(chan denial, 1), err: denyErr}, shell: fakeShell{allowed: make(chan bool, 1)},
	}
	bridge := &Bridge{In: inR, Out: outW, Feed: a.feed, Denier: a.deny, Shell: a.shell, Place: "This Mac", Open: func() string { return "http://127.0.0.1:1/open" }}
	go func() {
		a.done <- bridge.Run(t.Context())
		_ = outW.Close()
	}()
	go func() {
		for lines := bufio.NewScanner(outR); lines.Scan(); {
			a.lines <- lines.Text()
		}
	}()
	t.Cleanup(func() { _ = inW.Close(); _ = outR.Close() })
	return a
}

func (a *app) say(line string) {
	a.t.Helper()
	if _, err := io.WriteString(a.in, line+"\n"); err != nil {
		a.t.Fatal(err)
	}
}

func (a *app) hear(kind string) map[string]any {
	a.t.Helper()
	deadline := time.After(5 * time.Second)
	for {
		select {
		case line := <-a.lines:
			var message map[string]any
			if err := json.Unmarshal([]byte(line), &message); err != nil {
				a.t.Fatalf("not a JSON line: %q", line)
			}
			if message["type"] == kind {
				return message
			}
		case <-deadline:
			a.t.Fatalf("no %q message", kind)
			return nil
		}
	}
}

func TestBridge_TellsTheAppWhereToOpenThenWhatWaits(t *testing.T) {
	a := startBridge(t, nil)
	if got := a.hear("ready"); got["url"] != "http://127.0.0.1:1/open" {
		t.Errorf("ready = %v", got)
	}
	a.feed <- live.Snapshot{Connected: true}
	if got := a.hear("status"); got["connected"] != true || got["waiting"] != 0.0 {
		t.Errorf("status = %v", got)
	}
	a.feed <- live.Snapshot{Connected: true, Requests: []live.Request{{ID: "c1", Workspace: "default", Sandbox: "s", Agent: "Codex", Host: "github.com", Reason: "Clone\nit."}}}
	if got := a.hear("alert"); got["title"] != "Codex Wants github.com" || got["requestId"] != "c1" {
		t.Errorf("alert = %v", got)
	}
	a.feed <- live.Snapshot{Connected: true}
	if got := a.hear("withdraw"); got["id"] != "default/s" {
		t.Errorf("withdraw = %v", got)
	}
}

func TestBridge_Deny(t *testing.T) {
	a := startBridge(t, nil)
	a.say(`{"type":"deny","id":"n1","workspace":"default","sandbox":"s","requestId":"c1","reason":"Use the mirror."}`)
	if got := <-a.deny.denied; got != (denial{"default", "s", "c1", "Use the mirror."}) {
		t.Errorf("denied %+v", got)
	}
	if got := a.hear("result"); got["id"] != "n1" || got["ok"] != true {
		t.Errorf("result = %v", got)
	}
}

func TestBridge_ADenialThatFailsIsSaid(t *testing.T) {
	for _, tc := range []struct {
		err  error
		want string
	}{
		{&openshell.StatusError{Code: openshell.ErrorNotFound, Message: "chunk not found"}, "It was already answered, or its sandbox is gone."},
		{errors.New("dial tcp: secret detail"), "OpenShell did not take the answer. Open the app to try again."},
	} {
		a := startBridge(t, tc.err)
		a.say(`{"type":"deny","id":"n1","workspace":"default","sandbox":"s","requestId":"c1"}`)
		<-a.deny.denied
		if got := a.hear("result"); got["ok"] != false || got["message"] != tc.want {
			t.Errorf("result = %v, want %q", got, tc.want)
		}
	}
}

// There is no way to say yes over the pipe: an Allow is given in the app,
// beside what it would allow.
func TestBridge_CannotAllowARequest(t *testing.T) {
	a := startBridge(t, nil)
	a.say(`{"type":"allow","id":"n1","workspace":"default","sandbox":"s","requestId":"c1"}`)
	a.say(`not json`)
	a.say(`{"type":"shell","allowed":true}`)
	if on := <-a.shell.allowed; !on {
		t.Error("the shell was not allowed")
	}
	select {
	case got := <-a.deny.denied:
		t.Errorf("something was sent to the gateway: %+v", got)
	default:
	}
}

func TestBridge_EndsWithTheApp(t *testing.T) {
	a := startBridge(t, nil)
	_ = a.in.Close()
	select {
	case err := <-a.done:
		if err != nil {
			t.Errorf("Run = %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("still running after the app closed its end")
	}
}

func TestBridge_ALongLineIsNotTheEnd(t *testing.T) {
	a := startBridge(t, nil)
	a.say(`{"type":"deny","reason":"` + strings.Repeat("x", 200_000) + `"}`)
	a.say(`{"type":"shell","allowed":false}`)
	if on := <-a.shell.allowed; on {
		t.Error("the shell was allowed")
	}
}
