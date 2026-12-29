package live

import (
	"context"
	"errors"
	"log/slog"
	"reflect"
	"sync"
	"time"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"
)

const (
	// listEvery is how often the list of sandboxes is read. The gateway has no
	// stream for sandboxes that come and go.
	listEvery = 3 * time.Second
	// recheckEvery is how often a sandbox's inbox is read without a sign that
	// it changed, in case the sign was missed.
	recheckEvery = 60 * time.Second
	// settle is how long an inbox is left alone after a sign of change, so
	// that a burst of them is one read.
	settle = 250 * time.Millisecond

	listTimeout = 5 * time.Second
	readTimeout = 10 * time.Second
	retryMin    = time.Second
	retryMax    = 5 * time.Second
)

// Source is what the hub needs of the gateway.
type Source interface {
	// Sandboxes lists the sandboxes of every workspace.
	Sandboxes(ctx context.Context) ([]*openshell.Sandbox, error)
	// Pending is a sandbox's requests that wait for an answer.
	Pending(ctx context.Context, workspace, sandbox string) ([]openshell.PolicyChunk, error)
	// Watch signals each time something about a sandbox may have changed. The
	// channel closes when the watch ends, or ctx does.
	Watch(ctx context.Context, workspace, sandbox string) (<-chan struct{}, error)
}

// Sandbox is a sandbox in a snapshot.
type Sandbox struct {
	Workspace string `json:"workspace"`
	Name      string `json:"name"`
	Agent     string `json:"agent"`
	Phase     string `json:"phase"`
	Waiting   int    `json:"waiting"`
	// Unreadable says that its requests could not be read just now: there may
	// be others than those that are known.
	Unreadable bool `json:"unreadable,omitempty"`
}

// Snapshot is everything that is known at one moment. While the gateway is
// away it holds what was last known.
type Snapshot struct {
	Error     string    `json:"error,omitempty"`
	Sandboxes []Sandbox `json:"sandboxes"`
	Requests  []Request `json:"requests"`
	Connected bool      `json:"connected"`
}

// Hub follows the gateway while anyone is subscribed, and not otherwise.
type Hub struct {
	source      Source
	subscribers map[chan Snapshot]bool
	run         *run
	mu          sync.Mutex
}

// NewHub makes a hub that follows source.
func NewHub(source Source) *Hub {
	return &Hub{source: source, subscribers: map[chan Snapshot]bool{}}
}

// Subscribe returns a channel of snapshots: the present one as soon as it is
// known, then one per change. A slow reader finds only the newest. The channel
// closes when ctx ends.
func (h *Hub) Subscribe(ctx context.Context) <-chan Snapshot {
	ch := make(chan Snapshot, 1)
	h.mu.Lock()
	h.subscribers[ch] = true
	if h.run == nil {
		h.run = &run{hub: h, followed: map[string]*followed{}}
		// Not the subscriber's context: the run serves those after it too.
		runCtx, stop := context.WithCancel(context.WithoutCancel(ctx))
		h.run.stop = stop
		go h.run.loop(runCtx)
	} else if h.run.last != nil {
		ch <- *h.run.last
	}
	h.mu.Unlock()

	context.AfterFunc(ctx, func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		delete(h.subscribers, ch)
		close(ch)
		if len(h.subscribers) == 0 {
			h.run.stop()
			h.run = nil
		}
	})
	return ch
}

// run is one stretch of following, from the first subscriber to the last. Its
// fields are guarded by the hub's mutex.
type run struct {
	hub       *Hub
	stop      context.CancelFunc
	followed  map[string]*followed
	order     []string
	last      *Snapshot
	failure   string
	connected bool
}

type followed struct {
	stop    context.CancelFunc
	sandbox *openshell.Sandbox
	pending []openshell.PolicyChunk
	// tried says that the inbox was read, or could not be. Until every
	// sandbox's was, there is no whole picture to show.
	tried bool
	// unreadable says that the last reading failed.
	unreadable bool
}

func (r *run) loop(ctx context.Context) {
	for {
		r.list(ctx)
		if !sleep(ctx, listEvery) {
			return
		}
	}
}

func (r *run) list(ctx context.Context) {
	listCtx, cancel := context.WithTimeout(ctx, listTimeout)
	defer cancel()
	sandboxes, err := r.hub.source.Sandboxes(listCtx)

	r.update(ctx, func() {
		if err != nil {
			if r.connected || r.last == nil {
				slog.Warn("cannot follow the gateway", "error", err)
			}
			r.connected, r.failure = false, failureInWords(err)
			return
		}
		r.connected, r.failure = true, ""
		r.followOnly(ctx, sandboxes)
	})
}

// followOnly starts following the sandboxes that are new and stops following
// those that are gone.
func (r *run) followOnly(ctx context.Context, sandboxes []*openshell.Sandbox) {
	present := make(map[string]bool, len(sandboxes))
	r.order = r.order[:0]
	for _, sandbox := range sandboxes {
		if sandbox == nil {
			continue
		}
		// The ID tells a sandbox from another made later under its name.
		key := sandbox.Workspace + "/" + sandbox.Name + "/" + sandbox.ID
		present[key] = true
		r.order = append(r.order, key)
		if f, known := r.followed[key]; known {
			f.sandbox = sandbox
			continue
		}
		followCtx, stop := context.WithCancel(ctx)
		f := &followed{sandbox: sandbox, stop: stop}
		r.followed[key] = f
		go r.follow(followCtx, f, sandbox.Workspace, sandbox.Name)
	}
	for key, f := range r.followed {
		if !present[key] {
			f.stop()
			delete(r.followed, key)
		}
	}
}

// follow keeps one sandbox's inbox current until ctx ends.
func (r *run) follow(ctx context.Context, f *followed, workspace, name string) {
	recheck := time.NewTicker(recheckEvery)
	defer recheck.Stop()

	var (
		changes <-chan struct{}
		again   <-chan time.Time
		wait    = retryMin
	)
	retryLater := func() {
		again = time.After(wait)
		wait = min(2*wait, retryMax)
	}
	watch := func() {
		var err error
		if changes, err = r.hub.source.Watch(ctx, workspace, name); err != nil {
			changes = nil
			retryLater()
		}
	}

	watch()
	for {
		if !r.read(ctx, f, workspace, name) && again == nil {
			retryLater()
		}
		select {
		case <-ctx.Done():
			return
		case <-recheck.C:
		case <-again:
			again = nil
			if changes == nil {
				watch()
			}
		case _, open := <-changes:
			if !open {
				changes = nil
				retryLater()
				continue
			}
			wait = retryMin
			if !sleep(ctx, settle) {
				return
			}
			drain(changes)
		}
	}
}

func (r *run) read(ctx context.Context, f *followed, workspace, name string) bool {
	readCtx, cancel := context.WithTimeout(ctx, readTimeout)
	defer cancel()
	pending, err := r.hub.source.Pending(readCtx, workspace, name)
	r.update(ctx, func() {
		if err != nil && !f.unreadable {
			slog.Warn("the requests of a sandbox could not be read", "workspace", workspace, "sandbox", name, "error", err)
		}
		f.tried, f.unreadable = true, err != nil
		if err == nil {
			f.pending = pending
		}
	})
	return err == nil
}

// update changes the state and tells the subscribers if that made a new
// picture. It does nothing once ctx has ended: a read that finishes late is
// about a run, or a sandbox, that nobody follows any more.
func (r *run) update(ctx context.Context, change func()) {
	r.hub.mu.Lock()
	defer r.hub.mu.Unlock()
	if ctx.Err() != nil {
		return
	}
	change()
	snapshot, whole := r.snapshot()
	if !whole || r.last != nil && reflect.DeepEqual(*r.last, snapshot) {
		return
	}
	r.last = &snapshot
	for ch := range r.hub.subscribers {
		select {
		case <-ch:
		default:
		}
		ch <- snapshot
	}
}

func (r *run) snapshot() (snapshot Snapshot, whole bool) {
	snapshot = Snapshot{Connected: r.connected, Error: r.failure, Sandboxes: []Sandbox{}, Requests: []Request{}}
	for _, key := range r.order {
		f := r.followed[key]
		if f == nil {
			continue
		}
		if !f.tried && r.connected && (r.last == nil || !r.last.Connected) {
			return Snapshot{}, false
		}
		pending, unreadable := f.pending, f.unreadable
		if !mayAsk(f.sandbox.Status.Phase) {
			pending, unreadable = nil, false
		}
		for i := range pending {
			snapshot.Requests = append(snapshot.Requests, newRequest(f.sandbox, &pending[i]))
		}
		snapshot.Sandboxes = append(snapshot.Sandboxes, Sandbox{
			Workspace: f.sandbox.Workspace, Name: f.sandbox.Name, Agent: AgentName(f.sandbox),
			Phase: string(f.sandbox.Status.Phase), Waiting: len(pending), Unreadable: unreadable,
		})
	}
	return snapshot, true
}

// mayAsk says whether something in a sandbox may be waiting for an answer. What
// a sandbox asked for before it finished or was stopped stays in its inbox, and
// nobody is held up by it.
func mayAsk(phase openshell.SandboxPhase) bool {
	switch phase {
	case openshell.SandboxCompleted, openshell.SandboxError, openshell.SandboxStopping, openshell.SandboxStopped,
		openshell.SandboxSuspending, openshell.SandboxSuspended, openshell.SandboxDeleting:
		return false
	default:
		return true
	}
}

// failureInWords says why the gateway could not be read, and nothing of the
// addresses or messages behind it.
func failureInWords(err error) string {
	switch {
	case openshell.IsUnavailable(err), openshell.IsDeadlineExceeded(err), errors.Is(err, context.DeadlineExceeded):
		return "OpenShell gateway is unreachable"
	case openshell.IsUnauthenticated(err), openshell.IsPermissionDenied(err):
		return "OpenShell refused this app's identity"
	default:
		return "OpenShell could not list the sandboxes"
	}
}

func sleep(ctx context.Context, d time.Duration) bool {
	select {
	case <-ctx.Done():
		return false
	case <-time.After(d):
		return true
	}
}

func drain(ch <-chan struct{}) {
	for {
		select {
		case _, open := <-ch:
			if !open {
				return
			}
		default:
			return
		}
	}
}
