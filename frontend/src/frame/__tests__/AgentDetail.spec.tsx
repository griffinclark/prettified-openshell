import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';

import type { PolicyChunk, Sandbox, SandboxPhase } from '../../types';

type Query = { data?: Sandbox; isError: boolean; error?: Error };
let mockSandbox: Query;
const mockMutate: Record<string, jest.Mock> = {};
const mockMutation = (name: string) => ({
  mutate: (mockMutate[name] ??= jest.fn()),
  reset: jest.fn(),
  isPending: false,
  isError: false,
});
jest.mock('../../api/sandboxes', () => ({
  useSandbox: () => mockSandbox,
  useSandboxLogs: () => ({
    data: {
      logs: [
        {
          timestampMs: 5,
          source: 'sandbox',
          level: 'OCSF',
          message: 'NET:OPEN [MED] DENIED npm(1) -> x.com:443 [x]',
        },
      ],
    },
  }),
  useStopSandbox: () => mockMutation('stop'),
  useStartSandbox: () => mockMutation('start'),
  useSuspendSandbox: () => mockMutation('suspend'),
  useResumeSandbox: () => mockMutation('resume'),
  useDeleteSandbox: () => mockMutation('delete'),
}));
let mockChunks: PolicyChunk[] = [];
jest.mock('../../api/policy', () => ({
  useDraftPolicy: () => ({ data: { chunks: mockChunks } }),
  useUndoDraftChunk: () => mockMutation('undo'),
  useSandboxPolicy: () => ({}),
  useEffectiveSandboxPolicy: () => ({
    data: {
      policySource: 'SANDBOX',
      policy: {
        networkPolicies: {
          npm: {
            endpoints: [
              {
                host: 'registry.npmjs.org',
                port: 443,
                protocol: 'rest',
                access: 'NETWORK_ACCESS_PRESET_READ_ONLY',
                enforcement: 'NETWORK_ENFORCEMENT_MODE_ENFORCE',
              },
            ],
            binaries: [{ path: '/usr/bin/npm' }],
          },
          _provider_openrouter: { endpoints: [{ host: 'openrouter.ai' }] },
        },
      },
    },
  }),
}));
jest.mock('../../api/providers', () => ({ useProviderExpiry: () => ({}) }));
jest.mock('../../api/auth', () => ({
  useFeatureFlags: () => ({
    terminal: true,
    draftPolicy: true,
    fileTransfer: true,
    settings: true,
    services: true,
  }),
  useAuthConfig: () => ({ data: { place: 'This Mac' } }),
}));
const mockOpenAgent = jest.fn();
jest.mock('../shells', () => ({
  useShells: () => ({ openAgent: mockOpenAgent }),
}));
jest.mock('../RequestCard', () => ({
  __esModule: true,
  default: ({
    chunk,
    agent,
    onDecided,
  }: {
    chunk: PolicyChunk;
    agent: string;
    onDecided: (kind: string) => void;
  }) => (
    <button onClick={() => onDecided('allowed')}>
      {agent} asks {chunk.id}
    </button>
  ),
}));
jest.mock('../FilesView', () => ({
  __esModule: true,
  default: () => <p>the files</p>,
}));

import AgentDetail from '../AgentDetail';

const sandbox = (phase: SandboxPhase = 'READY'): Sandbox =>
  ({
    metadata: {
      name: 'one',
      workspace: 'w',
      createdAtMs: 1,
      labels: { agent: 'codex' },
    },
    spec: {
      image: 'node:22',
      providers: ['openrouter'],
      command: ['codex', 'run me'],
    },
    status: { phase, conditions: [], currentPolicyVersion: 1 },
  }) as unknown as Sandbox;
const pending = (id: string): PolicyChunk => ({
  id,
  status: 'pending',
  confidence: 1,
  createdAtMs: 1,
  hitCount: 1,
  proposedRule: { endpoints: [{ host: 'x.com', port: 443 }] },
});

const Where = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
};
const show = (search = '') =>
  render(
    <MemoryRouter
      initialEntries={[`/workspaces/w/sandboxes/one${search}`]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AgentDetail workspace="w" name="one" />
      <Where />
    </MemoryRouter>,
  );
const press = (role: string, name: string) =>
  fireEvent.click(screen.getByRole(role, { name }));

describe('AgentDetail', () => {
  beforeEach(() => {
    Object.values(mockMutate).forEach((mutate) => mutate.mockReset());
    mockChunks = [];
    mockSandbox = { data: sandbox(), isError: false };
  });

  it('shows the requests above what happened', () => {
    mockChunks = [pending('r1')];
    show();
    expect(screen.getByText('Codex asks r1')).toBeInTheDocument();
    expect(screen.getByText('Blocked npm from x.com')).toBeInTheDocument();
  });

  it('keeps an answer on the page, and can take it back', () => {
    mockChunks = [pending('r1')];
    show();
    fireEvent.click(screen.getByText('Codex asks r1'));
    expect(screen.getByText('Allowed x.com.')).toBeInTheDocument();
    expect(screen.queryByText('Codex asks r1')).toBeNull();
    press('button', 'Undo');
    const [id, { onSuccess }] = mockMutate.undo.mock.calls[0];
    expect(id).toBe('r1');
    act(() => onSuccess());
    expect(screen.queryByText('Allowed x.com.')).toBeNull();
    expect(screen.getByText('Codex asks r1')).toBeInTheDocument();
  });

  it('says what the agent can reach, for which program, and through what', () => {
    show('?view=access');
    const rules = screen.getByText('registry.npmjs.org').closest('div');
    expect(rules).toHaveTextContent('Reading only for /usr/bin/npm');
    const provider = screen.getByText('openrouter.ai').closest('div');
    expect(provider).toHaveTextContent('Everything through openrouter');
    expect(
      screen.getByRole('link', { name: 'Edit access rules' }),
    ).toHaveAttribute('href', '/workspaces/w/sandboxes/one/details?tab=policy');
  });

  it('says how it was set up', () => {
    show('?view=setup');
    expect(screen.getByText('node:22')).toBeInTheDocument();
    expect(screen.getByText('codex "run me"')).toBeInTheDocument();
  });

  it('moves between its views and keeps the place in the address', () => {
    show();
    const tabs = within(screen.getByRole('tablist'));
    fireEvent.click(tabs.getByRole('tab', { name: 'Files' }));
    expect(screen.getByText('the files')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('?view=files');
    fireEvent.keyDown(tabs.getByRole('tab', { name: 'Files' }), {
      key: 'ArrowRight',
    });
    expect(tabs.getByRole('tab', { name: 'Access' })).toHaveFocus();
    expect(tabs.getByRole('tab', { selected: true })).toHaveTextContent(
      'Access',
    );
  });

  it('asks a stopped sandbox for no files, and offers no shell', () => {
    mockSandbox = { data: sandbox('STOPPED'), isError: false };
    show('?view=files');
    expect(screen.getByText('Start one to see its files.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open shell' })).toBeNull();
  });

  it('offers only what the phase allows', () => {
    show();
    press('button', 'More actions');
    expect(
      screen.getAllByRole('menuitem').map((item) => item.textContent),
    ).toEqual(['Stop', 'Suspend', 'All details', 'Delete…']);
    press('menuitem', 'Stop');
    expect(mockMutate.stop.mock.calls[0][0]).toBe('one');
  });

  it('offers to run a finished agent again', () => {
    mockSandbox = { data: sandbox('COMPLETED'), isError: false };
    show();
    press('button', 'More actions');
    expect(
      screen.getAllByRole('menuitem').map((item) => item.textContent),
    ).toEqual(['Run again', 'All details', 'Delete…']);
  });

  it('deletes only after the name was typed', () => {
    show();
    press('button', 'More actions');
    press('menuitem', 'Delete…');
    expect(mockMutate.delete).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('says that the agent is gone, and keeps it through a poll that failed', () => {
    mockSandbox = {
      data: sandbox(),
      isError: true,
      error: Object.assign(new Error('blip'), { status: 502 }),
    };
    const { unmount } = show();
    expect(screen.getByText('Blocked npm from x.com')).toBeInTheDocument();
    unmount();
    mockSandbox.error = Object.assign(new Error('not found'), { status: 404 });
    show();
    expect(screen.getByText('one no longer exists')).toBeInTheDocument();
  });
});
