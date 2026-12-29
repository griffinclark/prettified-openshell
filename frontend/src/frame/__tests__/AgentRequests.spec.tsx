import { act, fireEvent, render, screen } from '@testing-library/react';

import type { PolicyChunk } from '../../types';

let mockChunks: PolicyChunk[] = [];
const mockUndo = jest.fn();
jest.mock('../../api/policy', () => ({
  useDraftPolicy: () => ({ data: { chunks: mockChunks }, isError: false }),
  useUndoDraftChunk: () => ({ mutate: mockUndo, isPending: false }),
}));
jest.mock('../../api/sandboxes', () => ({
  useSandbox: () => ({ data: undefined }),
}));
jest.mock('../RequestCard', () => ({
  __esModule: true,
  default: ({
    chunk,
    isReplacement,
    onDecided,
  }: {
    chunk: PolicyChunk;
    isReplacement: boolean;
    onDecided: (kind: 'allowed') => void;
  }) => (
    <button onClick={() => onDecided('allowed')}>
      {chunk.id}
      {isReplacement && ' again'}
    </button>
  ),
}));

import AgentRequests from '../AgentRequests';

const chunk = (id: string, over: Partial<PolicyChunk> = {}): PolicyChunk => ({
  id,
  status: 'pending',
  ruleName: id,
  rationale: 'Because.',
  confidence: 1,
  createdAtMs: 1,
  hitCount: 1,
  proposedRule: { endpoints: [{ host: `${id}.com`, port: 443 }] },
  ...over,
});
const replacedBy = (id: string): Partial<PolicyChunk> => ({
  status: 'rejected',
  rejectionReason: `superseded by chunk ${id}`,
});
const page = () => <AgentRequests workspace="w" name="one" />;
const cards = () =>
  screen
    .queryAllByRole('button')
    .map(({ textContent }) => textContent)
    .filter((text) => text !== 'Undo');

describe('AgentRequests', () => {
  beforeEach(() => {
    mockChunks = [];
    jest.clearAllMocks();
  });

  // The gateway never changes a request: it puts another in its place.
  it('knows a request that took the place of one on screen', () => {
    mockChunks = [chunk('a')];
    const { rerender } = render(page());
    expect(cards()).toEqual(['a']);
    mockChunks = [chunk('a', replacedBy('b')), chunk('b')];
    rerender(page());
    expect(cards()).toEqual(['b again']);
    // And again, with one in between that was never seen.
    mockChunks = [
      chunk('a', replacedBy('b')),
      chunk('b', replacedBy('c')),
      chunk('c', replacedBy('d')),
      chunk('d'),
    ];
    rerender(page());
    expect(cards()).toEqual(['d again']);
  });

  it('has nothing to say of one that was replaced before it was seen', () => {
    mockChunks = [chunk('a', replacedBy('b')), chunk('b')];
    render(page());
    expect(cards()).toEqual(['b']);
  });

  it('puts a replacement where the replaced one was', () => {
    mockChunks = [chunk('a'), chunk('x')];
    const { rerender } = render(page());
    mockChunks = [chunk('a', replacedBy('b')), chunk('x'), chunk('b')];
    rerender(page());
    expect(cards()).toEqual(['b again', 'x']);
  });

  it('puts a new request below those that are there', () => {
    const drafted = {
      ruleName: 'allow_x_443',
      rationale: 'Allow x to connect to x.com:443.',
    };
    mockChunks = [chunk('a', drafted)];
    const { rerender } = render(page());
    mockChunks = [chunk('a', drafted), chunk('b')];
    rerender(page());
    expect(cards()).toEqual(['a', 'b']);
  });

  it('keeps the keyboard where the answer is', () => {
    mockChunks = [chunk('a')];
    render(page());
    const card = screen.getByRole('button', { name: 'a' });
    card.focus();
    fireEvent.click(card);
    expect(screen.getByRole('status')).toHaveTextContent('Allowed a.com.');
    expect(document.activeElement).toBe(screen.getByRole('status'));
  });

  it('shows a request again that was taken back somewhere else', () => {
    mockChunks = [chunk('a')];
    const { rerender } = render(page());
    fireEvent.click(screen.getByRole('button', { name: 'a' }));
    // The list is read anew, and does not know of the answer yet.
    rerender(page());
    expect(cards()).toEqual([]);
    mockChunks = [chunk('a', { status: 'approved' })];
    rerender(page());
    expect(screen.getByRole('status')).toBeInTheDocument();
    mockChunks = [chunk('a')];
    act(() => rerender(page()));
    expect(cards()).toEqual(['a']);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
