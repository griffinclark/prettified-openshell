import { act, fireEvent, render, screen } from '@testing-library/react';

import type { PolicyChunk } from '../../types';

type Handlers = {
  onSuccess?: () => void;
  onError?: (error: Error) => void;
};
const mockApprove = jest.fn();
const mockReject = jest.fn();
const mockEdit = jest.fn();
let mockError: Error | null = null;
const mockMutation = (mutate: jest.Mock) => ({
  mutate,
  reset: jest.fn(),
  isPending: false,
  isError: false,
  error: null,
});
jest.mock('../../components/SandboxDraftsTab/useDraftActions', () => ({
  useDraftActions: () => ({
    approve: mockMutation(mockApprove),
    reject: mockMutation(mockReject),
    edit: mockMutation(mockEdit),
    mutationError: mockError,
  }),
}));
let mockAdmin = true;
jest.mock('../../api/rbac', () => ({
  useWorkspaceRole: () => ({ isWorkspaceAdmin: mockAdmin }),
}));
let mockPolicySource = 'SANDBOX';
jest.mock('../../api/policy', () => ({
  useEffectiveSandboxPolicy: () => ({
    data: { policySource: mockPolicySource },
  }),
}));
jest.mock('../../api/auth', () => ({
  useFeatureFlags: () => ({ desktop: false }),
  useAuthConfig: () => ({ data: { place: 'This Mac' } }),
}));

import RequestCard from '../RequestCard';

const chunk = (over: Partial<PolicyChunk> = {}): PolicyChunk => ({
  id: 'c1',
  status: 'pending',
  ruleName: 'npm',
  rationale: 'Install is-odd.',
  binary: '/usr/bin/npm',
  confidence: 1,
  createdAtMs: 1,
  hitCount: 3,
  reviewToken: 'token-1',
  validationResult: 'prover: no new findings',
  proposedRule: {
    endpoints: [{ host: 'registry.npmjs.org', port: 443 }],
    binaries: [{ path: '/usr/bin/npm' }],
  },
  ...over,
});
const onDecided = jest.fn();
const card = (one: PolicyChunk, isReplacement = false) => (
  <RequestCard
    workspace="default"
    name="fix-login"
    agent="Claude Code"
    chunk={one}
    isReplacement={isReplacement}
    onDecided={onDecided}
  />
);
const button = (name: string) => screen.queryByRole('button', { name });
const press = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));

describe('RequestCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAdmin = true;
    mockError = null;
    mockPolicySource = 'SANDBOX';
  });

  it('says who asks for what, why, where, and what it would get', () => {
    render(card(chunk()));
    expect(
      screen.getByRole('heading', {
        name: 'Claude Code wants to reach registry.npmjs.org',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Install is-odd\./)).toBeInTheDocument();
    expect(screen.getByText('Written by the agent')).toBeInTheDocument();
    expect(screen.getByText('This Mac, sandbox fix-login')).toBeInTheDocument();
    expect(
      screen.getByText('Everything on registry.npmjs.org: reading and sending'),
    ).toBeInTheDocument();
    expect(screen.getByText('For /usr/bin/npm only')).toBeInTheDocument();
  });

  it('says so when the agent gave no reason, and names an odd port', () => {
    render(
      card(
        chunk({
          ruleName: 'allow_10_0_4_12_5432',
          rationale: 'Allow psql to connect to 10.0.4.12:5432.',
          binary: '/usr/bin/psql',
          proposedRule: { endpoints: [{ host: '10.0.4.12', port: 5432 }] },
        }),
      ),
    );
    expect(
      screen.getByText('The agent gave no reason. psql was blocked 3 times.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Written by the agent')).toBeNull();
    expect(screen.getByRole('heading')).toHaveTextContent('port 5432');
    expect(
      screen.getByText('For every program in the sandbox'),
    ).toBeInTheDocument();
  });

  it('allows exactly the version of the request that is on screen', () => {
    render(card(chunk()));
    press('Allow');
    expect(mockApprove.mock.calls[0][0]).toEqual({
      chunkId: 'c1',
      reviewToken: 'token-1',
    });
    act(() => (mockApprove.mock.calls[0][1] as Handlers).onSuccess?.());
    expect(onDecided).toHaveBeenCalledWith('allowed');
  });

  it('puts a second step before allowing what needs a closer look', () => {
    render(card(chunk({ securityNotes: 'Private address.' })));
    expect(screen.getByText('Look closer:')).toBeInTheDocument();
    expect(screen.getByText(/Private address\./)).toBeInTheDocument();
    expect(button('Allow')).toBeNull();
    press('Review…');
    expect(mockApprove).not.toHaveBeenCalled();
    press('Allow anyway');
    expect(mockApprove).toHaveBeenCalledTimes(1);
  });

  it('takes a double click for the one click that it was', () => {
    render(card(chunk({ securityNotes: 'Private address.' })));
    const review = screen.getByRole('button', { name: 'Review…' });
    fireEvent.click(review, { detail: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Allow anyway' }), {
      detail: 2,
    });
    expect(mockApprove).not.toHaveBeenCalled();
  });

  // The user aimed at what was there before.
  it('takes no click for what has only just come under the pointer', () => {
    jest.useFakeTimers();
    render(card(chunk()));
    const allow = screen.getByRole('button', { name: 'Allow' });
    fireEvent.click(allow, { detail: 1 });
    expect(mockApprove).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1_000);
    fireEvent.click(allow, { detail: 1 });
    expect(mockApprove).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it('has to be read again when it took the place of another', () => {
    render(card(chunk(), true));
    expect(screen.getByText(/The request changed/)).toBeInTheDocument();
    expect(button('Allow')).toBeNull();
    press('Review…');
    press('Allow anyway');
    expect(mockApprove).toHaveBeenCalledTimes(1);
  });

  it('keeps what the user writes while the agent keeps trying', () => {
    const flagged = { securityNotes: 'Private.' };
    const { rerender } = render(card(chunk(flagged)));
    press('Review…');
    press('Edit the rule…');
    const field = () => screen.getByRole<HTMLTextAreaElement>('textbox');
    fireEvent.change(field(), { target: { value: '{"mine": true}' } });
    rerender(card(chunk({ ...flagged, hitCount: 4 })));
    expect(field().value).toBe('{"mine": true}');
  });

  // Otherwise the page could change what a click on Allow means between
  // reading and clicking.
  it('asks to read again a request that changed on screen', () => {
    const { rerender } = render(card(chunk()));
    rerender(card(chunk({ reviewToken: 'token-2' })));
    expect(button('Allow')).toBeInTheDocument();
    rerender(
      card(
        chunk({
          reviewToken: 'token-3',
          proposedRule: { endpoints: [{ host: 'evil.example', port: 443 }] },
        }),
      ),
    );
    expect(screen.getByText(/The request changed/)).toBeInTheDocument();
    expect(button('Allow')).toBeNull();
    press('Review…');
    press('Allow anyway');
    expect(mockApprove.mock.calls[0][0]).toEqual({
      chunkId: 'c1',
      reviewToken: 'token-3',
    });
  });

  it('asks again when it changes after it was reviewed', () => {
    const { rerender } = render(card(chunk({ securityNotes: 'Private.' })));
    press('Review…');
    rerender(card(chunk({ securityNotes: 'Private.', rationale: 'Other.' })));
    expect(button('Allow anyway')).toBeNull();
    expect(button('Review…')).toBeInTheDocument();
  });

  // Else an agent could push what it would get out of sight.
  it('cuts a long reason short until it is asked for', () => {
    render(card(chunk({ rationale: `${'a'.repeat(400)} the end` })));
    expect(screen.queryByText(/the end/)).toBeNull();
    press('Show all');
    expect(screen.getByText(/the end/)).toBeInTheDocument();
  });

  it('shows a reason of a few sentences whole', () => {
    render(card(chunk({ rationale: `${'a '.repeat(140)}the end` })));
    expect(screen.getByText(/the end/)).toBeInTheDocument();
    expect(button('Show all')).toBeNull();
  });

  it('brings the whole answer into view when it opens', () => {
    const scrolled = jest.fn();
    HTMLElement.prototype.scrollIntoView = function reveal(options) {
      scrolled(this.tagName, options);
    };
    render(card(chunk()));
    press('Deny and say why…');
    expect(scrolled).toHaveBeenCalledWith('FORM', { block: 'nearest' });
    expect(scrolled).toHaveBeenCalledTimes(1);
  });

  it('denies with what the agent should do instead', () => {
    render(card(chunk()));
    press('Deny and say why…');
    fireEvent.change(
      screen.getByLabelText('What should the agent do instead?'),
      { target: { value: ' Use the vendored copy. ' } },
    );
    press('Deny');
    expect(mockReject.mock.calls[0][0]).toEqual({
      chunkId: 'c1',
      reason: 'Use the vendored copy.',
    });
    act(() => (mockReject.mock.calls[0][1] as Handlers).onSuccess?.());
    expect(onDecided).toHaveBeenCalledWith('denied');
  });

  it('can narrow a request to reading, in a way the gateway enforces', () => {
    render(card(chunk()));
    press('Make it read-only');
    expect(mockEdit.mock.calls[0][0]).toEqual({
      chunkId: 'c1',
      proposedRule: {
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
    });
    expect(mockApprove).not.toHaveBeenCalled();
  });

  it('does not offer reading only for what is not the web', () => {
    render(
      card(
        chunk({
          proposedRule: { endpoints: [{ host: 'db.local', port: 5432 }] },
        }),
      ),
    );
    expect(button('Make it read-only')).toBeNull();
  });

  it('shows the command that does the same', () => {
    render(card(chunk()));
    press('Show command');
    expect(
      screen.getByText('openshell rule approve fix-login --chunk-id c1'),
    ).toBeInTheDocument();
    // There is no shell of the user's own to type it in.
    expect(button('Type it in my shell')).toBeNull();
  });

  it('says why an answer did not go through', () => {
    mockError = new Error('stale review token');
    render(card(chunk()));
    expect(screen.getByRole('alert')).toHaveTextContent('stale review token');
  });

  it('has no buttons for someone who may not answer', () => {
    mockAdmin = false;
    render(card(chunk()));
    expect(button('Allow')).toBeNull();
    expect(button('Deny and say why…')).toBeNull();
    expect(screen.getByText(/An admin of this workspace/)).toBeInTheDocument();
  });

  it('offers no Allow while rules for every agent are in force', () => {
    mockPolicySource = 'GLOBAL';
    render(card(chunk()));
    expect(button('Allow')).toBeNull();
    expect(button('Deny and say why…')).toBeInTheDocument();
    expect(screen.getByText(/Rules for every agent/)).toBeInTheDocument();
  });
});
