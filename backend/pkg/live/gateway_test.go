package live

import (
	"context"
	"testing"
	"time"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"
	"github.com/ai-openshell/sdk-go/openshell/v1/fake"
)

type recordedDrafts struct {
	openshell.PolicyInterface
	workspace, sandbox string
	options            int
}

func (d *recordedDrafts) GetDraft(_ context.Context, workspace, sandbox string, opts ...openshell.GetDraftOption) (*openshell.DraftPolicy, error) {
	d.workspace, d.sandbox, d.options = workspace, sandbox, len(opts)
	return &openshell.DraftPolicy{Chunks: []openshell.PolicyChunk{
		{ID: "a", Status: "pending"}, {ID: "b", Status: "approved"}, {ID: "c"},
	}}, nil
}

func TestGatewaySource(t *testing.T) {
	ctx := t.Context()
	sdk := fake.NewClient()
	for _, workspace := range []string{"one", "two"} {
		if _, err := sdk.Workspaces().Create(ctx, workspace, nil); err != nil {
			t.Fatal(err)
		}
		if _, err := sdk.Sandboxes().Create(ctx, workspace, "agent", &openshell.SandboxSpec{}); err != nil {
			t.Fatal(err)
		}
	}
	drafts := &recordedDrafts{}
	source := NewGatewaySource(sdk.Sandboxes(), drafts)

	sandboxes, err := source.Sandboxes(ctx)
	if err != nil || len(sandboxes) != 2 {
		t.Errorf("Sandboxes = %d, %v, want those of every workspace", len(sandboxes), err)
	}

	pending, err := source.Pending(ctx, "one", "agent")
	if err != nil || len(pending) != 2 || pending[0].ID != "a" || pending[1].ID != "c" {
		t.Errorf("Pending = %+v, %v", pending, err)
	}
	if drafts.workspace != "one" || drafts.sandbox != "agent" || drafts.options != 1 {
		t.Errorf("asked for %+v", drafts)
	}

	watchCtx, cancel := context.WithCancel(ctx)
	changes, err := source.Watch(watchCtx, "one", "agent")
	if err != nil {
		t.Fatal(err)
	}
	cancel()
	deadline := time.After(5 * time.Second)
	for {
		select {
		case _, open := <-changes:
			if !open {
				return
			}
		case <-deadline:
			t.Fatal("the watch did not end with its context")
		}
	}
}
