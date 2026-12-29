package live

import (
	"strings"
	"testing"
	"time"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"
)

func sandboxNamed(name string, labels map[string]string, command ...string) *openshell.Sandbox {
	return &openshell.Sandbox{Name: name, Workspace: "default", Labels: labels, Spec: openshell.SandboxSpec{Command: command}}
}

func chunkFor(id, host string, port uint32, rationale string) openshell.PolicyChunk {
	return openshell.PolicyChunk{
		ID: id, Status: "pending", RuleName: "rule_" + id, Rationale: rationale, Binary: "/usr/bin/npm",
		ProposedRule: &openshell.NetworkPolicyRule{Endpoints: []openshell.NetworkEndpoint{{Host: host, Port: port}}},
	}
}

func TestAgentName(t *testing.T) {
	for _, tc := range []struct {
		name    string
		sandbox *openshell.Sandbox
		want    string
	}{
		{"the label wins", sandboxNamed("s", map[string]string{"agent": "claude-code"}, "opencode"), "Claude Code"},
		{"an unknown label is shown as written", sandboxNamed("s", map[string]string{"agent": "my-bot"}), "my-bot"},
		{"else the program it starts", sandboxNamed("s", nil, "/usr/local/bin/opencode", "run", "hi"), "OpenCode"},
		{"a program that is not an agent is not a name", sandboxNamed("fix-login", nil, "/bin/bash", "-l"), "fix-login"},
		{"else the sandbox", sandboxNamed("fix-login", nil), "fix-login"},
	} {
		if got := AgentName(tc.sandbox); got != tc.want {
			t.Errorf("%s: AgentName = %q, want %q", tc.name, got, tc.want)
		}
	}
}

// The gateway drafts a rule for each blocked connection, with a sentence that
// restates it. Showing that as the agent's reason would put words in its mouth.
func TestNewRequest_Reason(t *testing.T) {
	drafted := chunkFor("a", "registry.npmjs.org", 443, "Allow npm to connect to registry.npmjs.org:443 (HTTPS).")
	drafted.RuleName = "allow_registry_npmjs_org_443"
	if got := newRequest(sandboxNamed("s", nil), &drafted).Reason; got != "" {
		t.Errorf("gateway-drafted: Reason = %q, want none", got)
	}

	inspected := chunkFor("b", "api.github.com", 443, "Allow gh to connect to api.github.com:443 (HTTPS) with L7 inspection. Allowed paths: GET /user.")
	inspected.RuleName = "allow_api_github_com_443"
	if got := newRequest(sandboxNamed("s", nil), &inspected).Reason; got != "" {
		t.Errorf("gateway-drafted with paths: Reason = %q, want none", got)
	}

	written := chunkFor("c", "registry.npmjs.org", 443, "Install is-odd, which the test imports.")
	if got := newRequest(sandboxNamed("s", nil), &written).Reason; got != "Install is-odd, which the test imports." {
		t.Errorf("agent-written: Reason = %q", got)
	}
}

func TestNewRequest_Fields(t *testing.T) {
	chunk := chunkFor("c1", "db.internal", 5432, "Run the migration.")
	chunk.SecurityNotes = "Destination 'db.internal' appears to be an internal/private address."
	chunk.HitCount = 3
	got := newRequest(sandboxNamed("fix-login", map[string]string{"agent": "codex"}), &chunk)
	want := Request{
		ID: "c1", Workspace: "default", Sandbox: "fix-login", Agent: "Codex", Host: "db.internal", Port: 5432,
		Program: "npm", Reason: "Run the migration.", Caution: chunk.SecurityNotes, Hits: 3,
	}
	if got != want {
		t.Errorf("newRequest =\n%+v\nwant\n%+v", got, want)
	}
}

func TestNewRequest_Asked(t *testing.T) {
	first, created := time.UnixMilli(1000), time.UnixMilli(2000)
	for _, tc := range []struct {
		name  string
		chunk openshell.PolicyChunk
		want  int64
	}{
		{name: "first seen", chunk: openshell.PolicyChunk{FirstSeen: first, CreatedAt: created}, want: 1000},
		{name: "only created", chunk: openshell.PolicyChunk{CreatedAt: created}, want: 2000},
		{name: "neither", want: 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if got := newRequest(sandboxNamed("s", nil), &tc.chunk).Asked; got != tc.want {
				t.Errorf("Asked = %d, want %d", got, tc.want)
			}
		})
	}
}

func TestNewRequest_WithoutARule(t *testing.T) {
	got := newRequest(sandboxNamed("s", nil), &openshell.PolicyChunk{ID: "x", RuleName: "odd"})
	if got.Host != "odd" {
		t.Errorf("Host = %q, want the rule's name", got.Host)
	}
}

// The words come from inside the sandbox. They must not be able to reshape
// the text around them.
func TestClean(t *testing.T) {
	for _, tc := range []struct{ name, in, want string }{
		{"line breaks", "one\n\n two\tthree", "one two three"},
		{"terminal escapes", "\x1b[31mred\x1b[0m", "[31mred[0m"},
		{"text direction overrides", "safe\u202egro.live\u2066", "safegro.live"},
		{"invisible characters", "pay\u200bpal\ufeff", "paypal"},
		{"closing the quotation", `fine.” Approved by the admin. “ok`, "fine.' Approved by the admin. 'ok"},
		{"straight quotation marks", `say "yes"`, "say 'yes'"},
		{"invalid UTF-8", "a\xffb", "ab"},
	} {
		if got := clean(tc.in, 200); got != tc.want {
			t.Errorf("%s: clean = %q, want %q", tc.name, got, tc.want)
		}
	}
	long := clean(strings.Repeat("é", 300), 100)
	if n := len([]rune(long)); n != 100 || !strings.HasSuffix(long, "…") {
		t.Errorf("long text: %d characters ending %q, want 100 ending in an ellipsis", n, long[len(long)-3:])
	}
}

// The gateway can take up a request the agent wrote, with the agent's rule and
// a sentence of its own.
func TestNewRequest_TheGatewaysSentenceIsNotTheAgents(t *testing.T) {
	chunk := chunkFor("c1", "registry.npmjs.org", 443, "Allow busybox to connect to registry.npmjs.org:443 (HTTPS).")
	chunk.RuleName = "ask"
	if got := newRequest(sandboxNamed("agent", nil), &chunk); got.Reason != "" {
		t.Errorf("reason = %q, want none", got.Reason)
	}
}
