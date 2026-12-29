import type { Sandbox, SandboxPhase } from '../../types';
import { agentName, agentState } from '../agent';

const sandbox = (
  over: { labels?: Record<string, string>; command?: string[] } = {},
  phase: SandboxPhase = 'READY',
  exitCode?: number,
): Sandbox =>
  ({
    metadata: { name: 'fix-login', labels: over.labels },
    spec: { command: over.command },
    status: { phase, exitCode },
  }) as unknown as Sandbox;

// The same names as AgentName in backend/pkg/live/request.go, so that an
// alert and the window call an agent the same.
describe('agentName', () => {
  it.each([
    ['its label', { labels: { agent: 'claude' } }, 'Claude Code'],
    ['its label in capitals', { labels: { agent: 'OpenCode' } }, 'OpenCode'],
    ['a label nobody knows', { labels: { agent: 'my bot' } }, 'my bot'],
    ['its command', { command: ['/usr/bin/codex', 'run'] }, 'Codex'],
    ['nothing at all', { command: ['/bin/bash'] }, undefined],
    ['no command', {}, undefined],
  ])('goes by %s', (_what, over, want) => {
    expect(agentName(sandbox(over))).toBe(want);
  });
});

describe('agentState', () => {
  it.each<[SandboxPhase, number, number | undefined, string]>([
    ['READY', 0, undefined, 'running'],
    ['READY', 2, undefined, 'waiting'],
    ['STOPPED', 2, undefined, 'stopped'],
    ['STOPPED', 0, 1, 'failed'],
    ['SUSPENDED', 0, undefined, 'stopped'],
    ['COMPLETED', 0, 0, 'finished'],
    ['ERROR', 1, undefined, 'failed'],
    ['PROVISIONING', 0, undefined, 'changing'],
    ['DELETING', 1, undefined, 'changing'],
    ['UNKNOWN', 0, undefined, 'unknown'],
  ])('%s with %i requests, exit code %s, is %s', (phase, n, exit, want) => {
    expect(agentState(sandbox({}, phase, exit), n)).toBe(want);
  });
});
