package live

import (
	"context"
	"errors"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"
)

// fakeSource is a gateway held in memory.
type fakeSource struct { //nolint:govet // fieldalignment: readability over padding
	mu        sync.Mutex
	sandboxes []*openshell.Sandbox
	pending   map[string][]openshell.PolicyChunk
	watchers  map[string]chan struct{}
	down      error
	noWatch   bool
	// unreadable is a sandbox whose inbox cannot be read.
	unreadable string
	lists      int
	reads      int
}

func newFakeSource(names ...string) *fakeSource {
	s := &fakeSource{pending: map[string][]openshell.PolicyChunk{}, watchers: map[string]chan struct{}{}}
	for _, name := range names {
		s.sandboxes = append(s.sandboxes, sandboxNamed(name, nil))
	}
	return s
}

func (s *fakeSource) Sandboxes(context.Context) ([]*openshell.Sandbox, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.lists++
	return s.sandboxes, s.down
}

func (s *fakeSource) Pending(_ context.Context, _, name string) ([]openshell.PolicyChunk, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.reads++
	if s.unreadable == name {
		return nil, errors.New("no inbox")
	}
	return s.pending[name], s.down
}

func (s *fakeSource) Watch(ctx context.Context, _, name string) (<-chan struct{}, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.noWatch || s.down != nil {
		return nil, errors.New("no watch")
	}
	ch := make(chan struct{}, 8)
	s.watchers[name] = ch
	return ch, nil
}

// ask puts a request in a sandbox's inbox and tells whoever watches it.
func (s *fakeSource) ask(name string, chunks ...openshell.PolicyChunk) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pending[name] = chunks
	if ch := s.watchers[name]; ch != nil {
		ch <- struct{}{}
	}
}

func (s *fakeSource) set(change func()) {
	s.mu.Lock()
	defer s.mu.Unlock()
	change()
}

func (s *fakeSource) counts() (lists, reads int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.lists, s.reads
}

// latest is the newest snapshot once everything has settled.
func latest(t *testing.T, ch <-chan Snapshot) Snapshot {
	t.Helper()
	synctest.Wait()
	select {
	case snapshot, open := <-ch:
		if !open {
			t.Fatal("the subscription ended")
		}
		return snapshot
	default:
		t.Fatal("no snapshot")
		return Snapshot{}
	}
}

func quiet(t *testing.T, ch <-chan Snapshot) {
	t.Helper()
	synctest.Wait()
	select {
	case snapshot := <-ch:
		t.Fatalf("unexpected snapshot: %+v", snapshot)
	default:
	}
}

func TestHub_ANewRequestArrivesAtOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		source := newFakeSource("agent")
		snapshots := NewHub(source).Subscribe(ctx)
		if first := latest(t, snapshots); !first.Connected || len(first.Sandboxes) != 1 || len(first.Requests) != 0 {
			t.Fatalf("first snapshot = %+v", first)
		}
		asked := time.Now()
		source.ask("agent", chunkFor("c1", "github.com", 443, "Clone it."))
		time.Sleep(settle)
		got := latest(t, snapshots)
		if len(got.Requests) != 1 || got.Requests[0].ID != "c1" || got.Sandboxes[0].Waiting != 1 {
			t.Errorf("snapshot = %+v", got)
		}
		if waited := time.Since(asked); waited > time.Second {
			t.Errorf("took %v", waited)
		}
		cancel()
		synctest.Wait()
	})
}

// The first snapshot is whole: what waits at the start is known before anyone
// is told that the gateway is connected.
func TestHub_TheFirstSnapshotIsWhole(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		source := newFakeSource("one", "two")
		source.ask("one", chunkFor("c1", "github.com", 443, "Clone it."))
		source.ask("two", chunkFor("c2", "pypi.org", 443, "Install."))
		if got := latest(t, NewHub(source).Subscribe(ctx)); len(got.Requests) != 2 {
			t.Errorf("first snapshot has %d requests, want 2", len(got.Requests))
		}
		cancel()
		synctest.Wait()
	})
}

func TestHub_AMissedEventIsMadeUpFor(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		source := newFakeSource("agent")
		source.noWatch = true
		snapshots := NewHub(source).Subscribe(ctx)
		latest(t, snapshots)
		source.ask("agent", chunkFor("c1", "github.com", 443, "Clone it."))
		time.Sleep(recheckEvery + time.Second)
		if got := latest(t, snapshots); len(got.Requests) != 1 {
			t.Errorf("requests = %+v", got.Requests)
		}
		cancel()
		synctest.Wait()
	})
}

func TestHub_SandboxesComeAndGo(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		source := newFakeSource("old")
		source.ask("old", chunkFor("c1", "github.com", 443, "Clone it."))
		snapshots := NewHub(source).Subscribe(ctx)
		latest(t, snapshots)
		source.set(func() { source.sandboxes = []*openshell.Sandbox{sandboxNamed("new", nil)} })
		time.Sleep(listEvery + time.Second)
		got := latest(t, snapshots)
		if len(got.Sandboxes) != 1 || got.Sandboxes[0].Name != "new" || len(got.Requests) != 0 {
			t.Errorf("snapshot = %+v", got)
		}
		source.ask("new", chunkFor("c2", "pypi.org", 443, "Install."))
		time.Sleep(settle)
		if got := latest(t, snapshots); len(got.Requests) != 1 {
			t.Errorf("the new sandbox is not followed: %+v", got)
		}
		cancel()
		synctest.Wait()
	})
}

func TestHub_TheGatewayGoesAwayAndComesBack(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		source := newFakeSource("agent")
		source.ask("agent", chunkFor("c1", "github.com", 443, "Clone it."))
		snapshots := NewHub(source).Subscribe(ctx)
		latest(t, snapshots)

		source.set(func() {
			source.down = &openshell.StatusError{Code: openshell.ErrorUnavailable, Message: "dial tcp 10.0.0.1: secret detail"}
			close(source.watchers["agent"])
			source.watchers = map[string]chan struct{}{}
		})
		time.Sleep(listEvery + time.Second)
		got := latest(t, snapshots)
		if got.Connected || got.Error != "OpenShell gateway is unreachable" || len(got.Requests) != 1 {
			t.Errorf("while away = %+v", got)
		}

		source.set(func() { source.down = nil })
		time.Sleep(retryMax + listEvery)
		if got := latest(t, snapshots); !got.Connected || got.Error != "" {
			t.Errorf("back = %+v", got)
		}
		source.ask("agent")
		time.Sleep(settle)
		if got := latest(t, snapshots); len(got.Requests) != 0 {
			t.Errorf("the sandbox is no longer followed: %+v", got)
		}
		cancel()
		synctest.Wait()
	})
}

func TestHub_NothingNewIsNotSent(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		source := newFakeSource("agent")
		snapshots := NewHub(source).Subscribe(ctx)
		latest(t, snapshots)
		time.Sleep(5 * time.Minute)
		quiet(t, snapshots)
		cancel()
		synctest.Wait()
	})
}

// A sandbox that floods its log or inbox must not turn into a flood of reads.
func TestHub_ABurstIsReadOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		source := newFakeSource("agent")
		snapshots := NewHub(source).Subscribe(ctx)
		latest(t, snapshots)
		_, before := source.counts()
		for range 8 {
			source.ask("agent", chunkFor("c1", "github.com", 443, "Clone it."))
		}
		time.Sleep(2 * settle)
		synctest.Wait()
		if _, reads := source.counts(); reads-before > 2 {
			t.Errorf("%d reads for one burst", reads-before)
		}
		cancel()
		synctest.Wait()
	})
}

// Nobody is looking: the gateway is left alone, and a later subscriber still
// gets a fresh picture.
func TestHub_StopsWithItsLastSubscriber(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		source := newFakeSource("agent")
		hub := NewHub(source)
		first, cancelFirst := context.WithCancel(t.Context())
		second, cancelSecond := context.WithCancel(t.Context())
		one, two := hub.Subscribe(first), hub.Subscribe(second)
		latest(t, one)
		latest(t, two)
		cancelFirst()
		synctest.Wait()
		if _, open := <-one; open {
			t.Error("the first subscription is still open")
		}
		before, _ := source.counts()
		time.Sleep(time.Minute)
		if lists, _ := source.counts(); lists == before {
			t.Error("stopped while someone was still subscribed")
		}
		cancelSecond()
		synctest.Wait()
		before, _ = source.counts()
		time.Sleep(time.Minute)
		if lists, _ := source.counts(); lists != before {
			t.Error("still asking the gateway with nobody subscribed")
		}
		third, cancelThird := context.WithCancel(t.Context())
		if got := latest(t, hub.Subscribe(third)); !got.Connected || len(got.Sandboxes) != 1 {
			t.Errorf("a new subscriber got %+v", got)
		}
		cancelThird()
		synctest.Wait()
	})
}

func TestHub_ALateSubscriberGetsThePictureAtOnce(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		hub := NewHub(newFakeSource("agent"))
		latest(t, hub.Subscribe(ctx))
		if got := latest(t, hub.Subscribe(ctx)); len(got.Sandboxes) != 1 {
			t.Errorf("snapshot = %+v", got)
		}
		cancel()
		synctest.Wait()
	})
}

// Nobody waits for the answer to a request of a sandbox that does not run, so
// it does not count and nothing alerts about it.
func TestHub_OnlyASandboxThatRunsWaits(t *testing.T) {
	for phase, waits := range map[openshell.SandboxPhase]bool{
		openshell.SandboxReady: true, openshell.SandboxStarting: true, openshell.SandboxProvisioning: true,
		openshell.SandboxCompleted: false, openshell.SandboxError: false, openshell.SandboxStopped: false,
		openshell.SandboxStopping: false, openshell.SandboxSuspended: false, openshell.SandboxDeleting: false,
	} {
		t.Run(string(phase), func(t *testing.T) {
			synctest.Test(t, func(t *testing.T) {
				ctx, cancel := context.WithCancel(t.Context())
				source := newFakeSource("agent")
				source.sandboxes[0].Status.Phase = phase
				source.ask("agent", chunkFor("c1", "github.com", 443, "Clone it."))
				want := 0
				if waits {
					want = 1
				}
				got := latest(t, NewHub(source).Subscribe(ctx))
				if len(got.Requests) != want || got.Sandboxes[0].Waiting != want {
					t.Errorf("%d requests, %d waiting, want %d", len(got.Requests), got.Sandboxes[0].Waiting, want)
				}
				cancel()
				synctest.Wait()
			})
		})
	}
}

// The app can be started before its gateway.
func TestHub_TheFirstPictureAfterAnOutageIsWhole(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		source := newFakeSource("one", "two")
		source.ask("one", chunkFor("c1", "github.com", 443, "Clone it."))
		source.ask("two", chunkFor("c2", "pypi.org", 443, "Install."))
		source.down = errors.New("down")
		snapshots := NewHub(source).Subscribe(ctx)
		if got := latest(t, snapshots); got.Connected {
			t.Fatalf("while away = %+v", got)
		}
		source.set(func() { source.down = nil })
		for got := range snapshots {
			if len(got.Requests) != 2 {
				t.Errorf("first picture has %d requests, want 2", len(got.Requests))
			}
			break
		}
		cancel()
		synctest.Wait()
	})
}

func TestHub_SaysWhichSandboxItCannotRead(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		source := newFakeSource("good", "bad")
		source.unreadable = "bad"
		snapshots := NewHub(source).Subscribe(ctx)
		got := latest(t, snapshots)
		if len(got.Sandboxes) != 2 || got.Sandboxes[0].Unreadable || !got.Sandboxes[1].Unreadable {
			t.Errorf("sandboxes = %+v", got.Sandboxes)
		}
		source.set(func() { source.unreadable = "" })
		time.Sleep(retryMax)
		if got := latest(t, snapshots); got.Sandboxes[1].Unreadable {
			t.Errorf("read again = %+v", got.Sandboxes)
		}
		cancel()
		synctest.Wait()
	})
}
