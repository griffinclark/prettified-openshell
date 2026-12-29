// Package live follows the gateway and keeps one picture of the sandboxes and
// of the access requests that wait for the user (ADR 0006). It exists for a
// dashboard with sign-in off, on its user's own machine: following needs an
// identity at the gateway while nobody has a request open, and behind an auth
// proxy the BFF has none.
package live

import (
	"path"
	"regexp"
	"strings"
	"time"
	"unicode"

	openshell "github.com/ai-openshell/sdk-go/openshell/v1"
)

// AgentLabel is the sandbox label that says which agent runs in it.
const AgentLabel = "agent"

// How much of a text from inside a sandbox is shown.
const (
	maxReason  = 160
	maxCaution = 120
	maxName    = 60
)

// Request is a request for access that waits for an answer. Everything but
// the workspace and the sandbox comes from inside the sandbox, or from a
// gateway sentence about it, and is cleaned for display.
type Request struct {
	ID        string `json:"id"`
	Workspace string `json:"workspace"`
	Sandbox   string `json:"sandbox"`
	Agent     string `json:"agent"`
	Host      string `json:"host"`
	Program   string `json:"program,omitempty"`
	// Reason is the agent's own words. It is empty for a rule the gateway
	// drafted from a blocked connection: nobody gave a reason then.
	Reason string `json:"reason,omitempty"`
	// Caution is what the gateway found worth a closer look.
	Caution string `json:"caution,omitempty"`
	// Asked is when it was first made, in Unix milliseconds, or 0 if the gateway
	// does not say.
	Asked int64  `json:"-"`
	Port  uint32 `json:"port,omitempty"`
	Hits  int32  `json:"hits,omitempty"`
}

// agentNames are the agents OpenShell has images for, and a few more, under
// the names of their programs.
var agentNames = map[string]string{
	"aider":        "Aider",
	"claude":       "Claude Code",
	"claude-code":  "Claude Code",
	"codex":        "Codex",
	"copilot":      "Copilot",
	"cursor-agent": "Cursor",
	"gemini":       "Gemini",
	"goose":        "Goose",
	"hermes":       "Hermes",
	"opencode":     "OpenCode",
}

// AgentName is what to call whoever works in a sandbox: its label, else the
// agent its command starts, else the sandbox itself.
func AgentName(sandbox *openshell.Sandbox) string {
	if label := sandbox.Labels[AgentLabel]; label != "" {
		if name, known := agentNames[strings.ToLower(label)]; known {
			return name
		}
		return clean(label, maxName)
	}
	if command := sandbox.Spec.Command; len(command) > 0 {
		if name, known := agentNames[path.Base(command[0])]; known {
			return name
		}
	}
	return sandbox.Name
}

// draftedRationale is the sentence the supervisor writes for a rule it drafts
// from a blocked connection (openshell-supervisor mechanistic_mapper.rs).
var draftedRationale = regexp.MustCompile(`^Allow .+ to connect to \S+:\d+( \([^)]*\))?( with L7 inspection\. Allowed paths: .*)?\.$`)

// drafted says whether the gateway wrote this request's reason, not the agent.
// The API does not carry who did. The rule's name does not say either: the
// gateway can take up an agent's rule with a sentence of its own.
func drafted(chunk *openshell.PolicyChunk) bool {
	return draftedRationale.MatchString(chunk.Rationale)
}

func newRequest(sandbox *openshell.Sandbox, chunk *openshell.PolicyChunk) Request {
	request := Request{
		ID:        chunk.ID,
		Workspace: sandbox.Workspace,
		Sandbox:   sandbox.Name,
		Agent:     AgentName(sandbox),
		Host:      clean(chunk.RuleName, maxName),
		Caution:   clean(chunk.SecurityNotes, maxCaution),
		Asked:     askedAt(chunk),
		Hits:      chunk.HitCount,
	}
	if chunk.Binary != "" {
		request.Program = clean(path.Base(chunk.Binary), maxName)
	}
	if !drafted(chunk) {
		request.Reason = clean(chunk.Rationale, maxReason)
	}
	if rule := chunk.ProposedRule; rule != nil && len(rule.Endpoints) > 0 {
		endpoint := &rule.Endpoints[0]
		if endpoint.Host != "" {
			request.Host = clean(endpoint.Host, maxName)
		}
		request.Port = endpoint.Port
		if request.Port == 0 && len(endpoint.Ports) > 0 {
			request.Port = endpoint.Ports[0]
		}
	}
	return request
}

func askedAt(chunk *openshell.PolicyChunk) int64 {
	for _, at := range []time.Time{chunk.FirstSeen, chunk.CreatedAt} {
		if !at.IsZero() {
			return at.UnixMilli()
		}
	}
	return 0
}

// clean makes a text from inside a sandbox safe to put beside our own words:
// on one line, without control or invisible characters or marks that change
// the direction of the text, without a quotation mark that would end the
// quotation it is shown in, and no longer than limit characters.
func clean(text string, limit int) string {
	text = strings.Map(func(r rune) rune {
		switch {
		case unicode.IsSpace(r):
			return ' '
		case r == unicode.ReplacementChar, !unicode.IsPrint(r):
			return -1
		case strings.ContainsRune("\"“”„‟«»", r):
			return '\''
		}
		return r
	}, strings.ToValidUTF8(text, ""))
	text = strings.Join(strings.Fields(text), " ")
	if runes := []rune(text); len(runes) > limit {
		return strings.TrimSpace(string(runes[:limit-1])) + "…"
	}
	return text
}
