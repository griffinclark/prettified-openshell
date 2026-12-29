import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import type { DraftSandboxSummary, LiveSnapshot } from '../../types';

let mockAdmin = true;
jest.mock('../../api/rbac', () => ({
  useUserRole: () => ({ isPlatformAdmin: mockAdmin, isLoading: false }),
}));
let mockDraftPolicy = true;
jest.mock('../../api/auth', () => ({
  useFeatureFlags: () => ({ draftPolicy: mockDraftPolicy }),
}));
const mockWorkspaces = { data: [{ metadata: { name: 'a' } }] };
jest.mock('../../api/workspaces', () => ({
  useWorkspaces: () => ({ ...mockWorkspaces, isLoading: false }),
}));
const none = {
  items: [] as DraftSandboxSummary[],
  totalPending: 0,
  isLoading: false,
  isError: false,
  error: null as Error | null,
  failedWorkspaces: [] as string[],
  refetch: jest.fn(),
};
let mockAll = none;
let mockEach = none;
const mockAsked: Record<string, boolean> = {};
jest.mock('../../api/draftSummary', () => ({
  useAllWorkspacesDraftSummary: (enabled: boolean) => {
    mockAsked.all = enabled;
    return mockAll;
  },
  useWorkspacesDraftSummaries: (_names: string[], enabled: boolean) => {
    mockAsked.each = enabled;
    return mockEach;
  },
}));
let mockLive: Partial<LiveSnapshot> | undefined;
jest.mock('../live', () => ({ useLive: () => mockLive }));
// The requests of one agent have their own tests.
jest.mock('../AgentRequests', () => ({
  __esModule: true,
  default: ({ workspace, name }: { workspace: string; name: string }) => (
    <article>
      {workspace}/{name}
    </article>
  ),
}));

import RequestsPage from '../RequestsPage';

const entry = (over: Partial<DraftSandboxSummary>): DraftSandboxSummary => ({
  workspace: 'a',
  sandboxName: 'one',
  pendingCount: 1,
  hasSecurityFlags: false,
  latestDraftMs: 1,
  ...over,
});
const page = () => (
  <MemoryRouter
    future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
  >
    <RequestsPage />
  </MemoryRouter>
);
const shown = () =>
  screen.queryAllByRole('article').map((article) => article.textContent);

describe('RequestsPage', () => {
  beforeEach(() => {
    mockAdmin = true;
    mockDraftPolicy = true;
    mockAll = none;
    mockEach = none;
    mockLive = undefined;
  });

  it('reads all workspaces at once for an admin, each of theirs for others', () => {
    const { unmount } = render(page());
    expect(mockAsked).toEqual({ all: true, each: false });
    unmount();
    mockAdmin = false;
    render(page());
    expect(mockAsked).toEqual({ all: false, each: true });
  });

  it('puts what needs a closer look first, then the newest', () => {
    mockAll = {
      ...none,
      totalPending: 3,
      items: [
        entry({ sandboxName: 'older' }),
        entry({ sandboxName: 'newer', latestDraftMs: 2 }),
        entry({ sandboxName: 'flagged', hasSecurityFlags: true }),
      ],
    };
    render(page());
    expect(shown()).toEqual(['a/flagged', 'a/newer', 'a/older']);
    expect(screen.getByText('3 requests waiting for you')).toBeInTheDocument();
  });

  it('counts and puts first what an agent still waits for', () => {
    mockAll = {
      ...none,
      totalPending: 2,
      items: [
        entry({ sandboxName: 'finished', latestDraftMs: 9 }),
        entry({ sandboxName: 'running' }),
      ],
    };
    mockLive = {
      requests: [
        { workspace: 'a', sandbox: 'running' },
      ] as LiveSnapshot['requests'],
      sandboxes: [
        { workspace: 'a', name: 'running' },
        { workspace: 'a', name: 'finished' },
      ] as LiveSnapshot['sandboxes'],
    };
    render(page());
    expect(shown()).toEqual(['a/running', 'a/finished']);
    expect(screen.getByText('1 request waiting for you')).toBeInTheDocument();
  });

  it('puts them in order again once it knows who waits, and only then', () => {
    const finished = entry({ sandboxName: 'finished', latestDraftMs: 9 });
    const running = entry({ sandboxName: 'running' });
    mockAll = { ...none, totalPending: 2, items: [finished, running] };
    const { rerender } = render(page());
    expect(shown()).toEqual(['a/finished', 'a/running']);

    const waits = (sandbox: string): Partial<LiveSnapshot> => ({
      requests: [{ workspace: 'a', sandbox }] as LiveSnapshot['requests'],
      sandboxes: [
        { workspace: 'a', name: 'running' },
        { workspace: 'a', name: 'finished' },
      ] as LiveSnapshot['sandboxes'],
    });
    mockLive = waits('running');
    rerender(page());
    expect(shown()).toEqual(['a/running', 'a/finished']);

    // From here on a card stays where the user saw it.
    mockLive = waits('finished');
    rerender(page());
    expect(shown()).toEqual(['a/running', 'a/finished']);
  });

  it('lets go of an agent that no longer exists', () => {
    mockAll = {
      ...none,
      totalPending: 2,
      items: [entry({ sandboxName: 'gone' }), entry({ sandboxName: 'here' })],
    };
    const { rerender } = render(page());
    expect(shown()).toEqual(['a/gone', 'a/here']);
    mockLive = {
      connected: true,
      requests: [],
      sandboxes: [
        { workspace: 'a', name: 'here' },
      ] as LiveSnapshot['sandboxes'],
    };
    rerender(page());
    expect(shown()).toEqual(['a/here']);
  });

  it('keeps an agent on the page after its last request was answered', () => {
    mockAll = { ...none, totalPending: 1, items: [entry({})] };
    const { rerender } = render(page());
    mockAll = none;
    rerender(page());
    // The answer, and how to undo it, is still there to see.
    expect(shown()).toEqual(['a/one']);
  });

  it('never says nothing is waiting while it does not know', () => {
    mockAll = { ...none, isLoading: true };
    const { unmount } = render(page());
    expect(screen.queryByText('Nothing is waiting for you.')).toBeNull();
    unmount();

    mockAll = { ...none, items: [entry({ unavailable: true })] };
    const second = render(page());
    expect(screen.queryByText('Nothing is waiting for you.')).toBeNull();
    expect(
      screen.getByText('The requests of 1 agent could not be read.'),
    ).toBeInTheDocument();
    second.unmount();

    mockAll = { ...none, isError: true, error: new Error('down') };
    render(page());
    expect(screen.queryByText('Nothing is waiting for you.')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('down');
  });

  it('names the workspaces that could not be read', () => {
    mockAdmin = false;
    mockEach = { ...none, failedWorkspaces: ['b'] };
    render(page());
    expect(screen.getByRole('alert')).toHaveTextContent('b');
    expect(screen.queryByText('Nothing is waiting for you.')).toBeNull();
  });

  it('says so when nothing is waiting, and when requests are switched off', () => {
    const { unmount } = render(page());
    expect(screen.getByText('Nothing is waiting for you.')).toBeInTheDocument();
    unmount();
    mockDraftPolicy = false;
    render(page());
    expect(screen.getByText(/switched off/)).toBeInTheDocument();
    expect(mockAsked).toEqual({ all: false, each: false });
  });

  it('does not say that none wait when an agent’s could not be read', () => {
    mockLive = {
      connected: true,
      requests: [],
      sandboxes: [
        {
          workspace: 'a',
          name: 'one',
          agent: 'Codex',
          phase: 'Ready',
          waiting: 0,
          unreadable: true,
        },
      ],
    };
    render(page());
    expect(
      screen.getByText('The requests of 1 agent could not be read.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Nothing is waiting for you.')).toBeNull();
  });
});
