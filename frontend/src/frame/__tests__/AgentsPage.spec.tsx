import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import type { LiveSnapshot, Sandbox, SandboxPhase } from '../../types';

const sandbox = (
  name: string,
  phase: SandboxPhase,
  createdAtMs: number,
  agent?: string,
): Sandbox =>
  ({
    metadata: {
      name,
      workspace: 'default',
      createdAtMs,
      labels: agent ? { agent } : undefined,
    },
    spec: {},
    status: { phase, conditions: [], currentPolicyVersion: 0 },
  }) as unknown as Sandbox;

type Query = {
  data?: Sandbox[];
  isLoading: boolean;
  isError: boolean;
  error?: Error;
  refetch: jest.Mock;
};
let mockSandboxes: Query;
const mockStop = jest.fn();
const mockStart = jest.fn();
jest.mock('../../api/sandboxes', () => ({
  useSandboxes: () => mockSandboxes,
  useStopSandbox: () => ({ mutate: mockStop }),
  useStartSandbox: () => ({ mutate: mockStart }),
  useSuspendSandbox: () => ({ mutate: jest.fn() }),
  useResumeSandbox: () => ({ mutate: jest.fn() }),
}));
let mockLive: LiveSnapshot | undefined;
jest.mock('../live', () => ({ useLive: () => mockLive }));
let mockSummary: Record<string, { pendingCount: number }> = {};
jest.mock('../../api/draftSummary', () => ({
  useWorkspaceDraftSummary: () => ({ bySandbox: mockSummary }),
}));
jest.mock('../../api/auth', () => ({
  useFeatureFlags: () => ({ terminal: true, draftPolicy: true }),
  useAuthConfig: () => ({ data: { place: 'This Mac' } }),
}));
const mockOpenAgent = jest.fn();
jest.mock('../shells', () => ({
  useShells: () => ({ openAgent: mockOpenAgent }),
}));
// The detail has its own tests.
jest.mock('../AgentDetail', () => ({
  __esModule: true,
  default: ({ name }: { name: string }) => <p>detail of {name}</p>,
}));

import AgentsPage from '../AgentsPage';

const Where = () => <output>{useLocation().pathname}</output>;
const show = (
  path:
    | string
    | { pathname: string; state: unknown } = '/workspaces/default/sandboxes',
) =>
  render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <Routes>
        <Route path="/workspaces/:workspace/sandboxes">
          <Route index element={<AgentsPage />} />
          <Route path=":sandbox" element={<AgentsPage />} />
        </Route>
        <Route path="*" element={null} />
      </Routes>
      <Where />
    </MemoryRouter>,
  );
const row = (name: string) =>
  within(screen.getByRole('link', { name: new RegExp(`^${name}`) }));
const where = () => screen.getByRole('status').textContent;

describe('AgentsPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLive = undefined;
    mockSummary = {};
    mockSandboxes = {
      isLoading: false,
      isError: false,
      refetch: jest.fn(),
      data: [
        sandbox('old', 'STOPPED', 1),
        sandbox('new', 'READY', 3, 'codex'),
        sandbox('mid', 'READY', 2, 'claude'),
      ],
    };
    window.innerWidth = 1200;
  });

  it('does not open an agent that was just deleted', () => {
    show({ pathname: '/workspaces/default/sandboxes', state: { gone: 'new' } });
    expect(where()).toBe('/workspaces/default/sandboxes/mid');
  });

  it('opens none when all there are go', () => {
    mockSandboxes.data = [sandbox('new', 'DELETING', 3)];
    show();
    expect(where()).toBe('/workspaces/default/sandboxes');
  });

  it('lists the newest first and opens the first', () => {
    show();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(
      [
        expect.stringMatching(/^new/),
        expect.stringMatching(/^mid/),
        expect.stringMatching(/^old/),
      ],
    );
    expect(where()).toBe('/workspaces/default/sandboxes/new');
    expect(screen.getByText('detail of new')).toBeInTheDocument();
  });

  it('opens one that waits before the newest', () => {
    mockSummary = { mid: { pendingCount: 1 } };
    show();
    expect(where()).toBe('/workspaces/default/sandboxes/mid');
    expect(row('mid').getByText('1 request waiting')).toBeInTheDocument();
    expect(
      screen.getByText('2 running, 1 waiting for you'),
    ).toBeInTheDocument();
  });

  it('opens none by itself where the list fills the window', () => {
    window.innerWidth = 600;
    show();
    expect(where()).toBe('/workspaces/default/sandboxes');
  });

  it('says what an agent wants when the server reports it live', () => {
    mockLive = {
      connected: true,
      sandboxes: [],
      requests: [
        {
          id: '1',
          workspace: 'default',
          sandbox: 'mid',
          agent: 'Claude Code',
          host: 'x.com',
          caution: 'Private.',
        },
        {
          id: '2',
          workspace: 'other',
          sandbox: 'new',
          agent: 'Codex',
          host: 'y.com',
        },
      ],
    };
    show();
    expect(
      row('mid').getByText('Wants x.com, look closer'),
    ).toBeInTheDocument();
    expect(row('new').getByText(/^Running for/)).toBeInTheDocument();
  });

  it('opens a shell beside a running agent, and none beside a stopped one', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Open shell in mid' }));
    expect(mockOpenAgent).toHaveBeenCalledWith('default', 'mid');
    expect(
      screen.queryByRole('button', { name: 'Open shell in old' }),
    ).toBeNull();
  });

  it('stops a running agent and starts a stopped one', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Stop new' }));
    expect(mockStop.mock.calls[0][0]).toBe('new');
    fireEvent.click(screen.getByRole('button', { name: 'Start old' }));
    expect(mockStart.mock.calls[0][0]).toBe('old');
  });

  // The gateway runs a finished agent again only once it was stopped.
  it('runs a finished agent again, by a stop and then a start', () => {
    mockSandboxes.data = [sandbox('done', 'COMPLETED', 3)];
    show();
    expect(screen.queryByRole('button', { name: 'Stop done' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Run done again' }));
    expect(mockStart).not.toHaveBeenCalled();
    const [name, { onSuccess }] = mockStop.mock.calls[0];
    expect(name).toBe('done');
    onSuccess();
    expect(mockStart.mock.calls[0][0]).toBe('done');
  });

  it('moves the selection with the arrow keys', () => {
    show('/workspaces/default/sandboxes/new');
    const first = screen.getByRole('link', { name: /^new/ });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowDown' });
    expect(where()).toBe('/workspaces/default/sandboxes/mid');
    expect(screen.getByRole('link', { name: /^mid/ })).toHaveFocus();
  });

  it('finds an agent by its name or by what it is', () => {
    show('/workspaces/default/sandboxes/new');
    fireEvent.click(screen.getByRole('button', { name: 'Find an agent' }));
    const field = screen.getByRole('searchbox', { name: 'Find an agent' });
    fireEvent.change(field, { target: { value: 'claude' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    fireEvent.change(field, { target: { value: 'zzz' } });
    expect(screen.getByText('No agent matches.')).toBeInTheDocument();
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('invites to start one when there is none', () => {
    mockSandboxes.data = [];
    show();
    expect(screen.getByText('No agents yet')).toBeInTheDocument();
  });

  it('keeps the list through a poll that fails, and says when there is none', () => {
    mockSandboxes = {
      ...mockSandboxes,
      isError: true,
      error: new Error('gateway down'),
    };
    const { unmount } = show();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    unmount();
    mockSandboxes.data = undefined;
    show();
    expect(screen.getByRole('alert')).toHaveTextContent('gateway down');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mockSandboxes.refetch).toHaveBeenCalled();
  });
});
