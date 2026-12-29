package live

import (
	"context"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"
)

type gatewaySource struct {
	sandboxes openshell.SandboxInterface
	policy    openshell.PolicyInterface
}

// NewGatewaySource is the gateway as a Source.
func NewGatewaySource(sandboxes openshell.SandboxInterface, policy openshell.PolicyInterface) Source {
	return &gatewaySource{sandboxes: sandboxes, policy: policy}
}

func (g *gatewaySource) Sandboxes(ctx context.Context) ([]*openshell.Sandbox, error) {
	return g.sandboxes.ListAll(ctx, "", openshell.ListOptions{AllWorkspaces: true})
}

func (g *gatewaySource) Pending(ctx context.Context, workspace, sandbox string) ([]openshell.PolicyChunk, error) {
	draft, err := g.policy.GetDraft(ctx, workspace, sandbox, openshell.WithStatusFilter("pending"))
	if err != nil {
		return nil, err
	}
	var pending []openshell.PolicyChunk
	for i := range draft.Chunks {
		if status := draft.Chunks[i].Status; status == "" || status == "pending" {
			pending = append(pending, draft.Chunks[i])
		}
	}
	return pending, nil
}

// Watch follows the sandbox's status. The gateway sends it again whenever a
// request is made or answered, as well as when the status itself changes.
func (g *gatewaySource) Watch(ctx context.Context, workspace, sandbox string) (<-chan struct{}, error) {
	watch, err := g.sandboxes.Watch(ctx, workspace, sandbox)
	if err != nil {
		return nil, err
	}
	changes := make(chan struct{}, 1)
	go func() {
		defer close(changes)
		defer watch.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case event, open := <-watch.ResultChan():
				if !open || event.Err != nil {
					return
				}
				// One waiting signal is as good as many.
				select {
				case changes <- struct{}{}:
				default:
				}
			}
		}
	}()
	return changes, nil
}
