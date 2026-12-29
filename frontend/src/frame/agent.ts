import type { Sandbox } from '../types';

// The sandbox label that says which agent runs in it.
export const AGENT_LABEL = 'agent';

// The agents OpenShell has images for, and a few more, under the names of
// their programs. The same list as agentNames in
// backend/pkg/live/request.go, so that an alert and the window agree.
const AGENT_NAMES = new Map([
  ['aider', 'Aider'],
  ['claude', 'Claude Code'],
  ['claude-code', 'Claude Code'],
  ['codex', 'Codex'],
  ['copilot', 'Copilot'],
  ['cursor-agent', 'Cursor'],
  ['gemini', 'Gemini'],
  ['goose', 'Goose'],
  ['hermes', 'Hermes'],
  ['opencode', 'OpenCode'],
]);

// The label to give a sandbox that runs a command, if it starts an agent.
export const agentLabelOf = (command?: string[]): string | undefined => {
  const program = command?.[0]?.split('/').pop() ?? '';
  return AGENT_NAMES.has(program) ? program : undefined;
};

// Which agent works in a sandbox, or undefined when nothing says.
export const agentName = (sandbox: Sandbox): string | undefined => {
  const label = sandbox.metadata.labels?.[AGENT_LABEL];
  if (label) {
    return AGENT_NAMES.get(label.toLowerCase()) ?? label;
  }
  const program = agentLabelOf(sandbox.spec.command);
  return program && AGENT_NAMES.get(program);
};

export type AgentState =
  | 'running'
  | 'waiting'
  | 'finished'
  | 'failed'
  | 'stopped'
  | 'changing'
  | 'unknown';

// How an agent is doing, for the list. Only one that runs can be waiting: a
// request of a stopped sandbox is still there, and nobody waits for it.
export const agentState = (sandbox: Sandbox, requests: number): AgentState => {
  switch (sandbox.status.phase) {
    case 'READY':
      return requests > 0 ? 'waiting' : 'running';
    case 'COMPLETED':
      return 'finished';
    case 'ERROR':
      return 'failed';
    case 'STOPPED':
      return sandbox.status.exitCode ? 'failed' : 'stopped';
    case 'SUSPENDED':
      return 'stopped';
    case 'PROVISIONING':
    case 'STARTING':
    case 'STOPPING':
    case 'SUSPENDING':
    case 'DELETING':
      return 'changing';
    default:
      return 'unknown';
  }
};
