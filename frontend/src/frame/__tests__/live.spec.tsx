import { act, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { LiveSnapshot } from '../../types';

let mockFeatures = { liveUpdates: true };
jest.mock('../../api/auth', () => ({ useFeatureFlags: () => mockFeatures }));

import { LiveProvider, useLive } from '../live';

class FakeEventSource extends EventTarget {
  static CLOSED = 2;
  static all: FakeEventSource[] = [];
  readyState = 1;
  constructor(readonly url: string) {
    super();
    FakeEventSource.all.push(this);
  }
  close() {
    this.readyState = 2;
  }
  say(snapshot: LiveSnapshot | string) {
    const data =
      typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot);
    act(() => {
      this.dispatchEvent(new MessageEvent('snapshot', { data }));
    });
  }
  fail(readyState: number) {
    this.readyState = readyState;
    act(() => {
      this.dispatchEvent(new Event('error'));
    });
  }
}

const snapshot = (over: Partial<LiveSnapshot> = {}): LiveSnapshot => ({
  connected: true,
  sandboxes: [
    {
      workspace: 'w',
      name: 'one',
      agent: 'Codex',
      phase: 'READY',
      waiting: 0,
    },
    {
      workspace: 'w',
      name: 'two',
      agent: 'Codex',
      phase: 'READY',
      waiting: 0,
    },
  ],
  requests: [],
  ...over,
});
const request = {
  id: 'r1',
  workspace: 'w',
  sandbox: 'one',
  agent: 'Codex',
  host: 'x.com',
};

const Probe = () => {
  const live = useLive();
  return (
    <p>
      {live
        ? `${live.connected ? 'connected' : 'lost'}, ${live.requests.length}`
        : 'none'}
    </p>
  );
};

let invalidated: string[];
const setup = () => {
  const client = new QueryClient();
  invalidated = [];
  jest.spyOn(client, 'invalidateQueries').mockImplementation((filters) => {
    invalidated.push(
      filters?.queryKey ? JSON.stringify(filters.queryKey) : 'everything',
    );
    return Promise.resolve();
  });
  return render(
    <QueryClientProvider client={client}>
      <LiveProvider>
        <Probe />
      </LiveProvider>
    </QueryClientProvider>,
  );
};

describe('LiveProvider', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockFeatures = { liveUpdates: true };
    FakeEventSource.all = [];
    Object.assign(global, { EventSource: FakeEventSource });
  });
  afterEach(() => jest.useRealTimers());

  it('opens nothing where the server reports nothing', () => {
    mockFeatures = { liveUpdates: false };
    setup();
    expect(FakeEventSource.all).toHaveLength(0);
    expect(screen.getByText('none')).toBeInTheDocument();
  });

  it('hands on what the server says, and reads again only what changed', () => {
    setup();
    const [stream] = FakeEventSource.all;
    stream.say(snapshot());
    expect(screen.getByText('connected, 0')).toBeInTheDocument();
    invalidated = [];

    stream.say(snapshot());
    expect(invalidated).toEqual([]);

    stream.say(snapshot({ requests: [request] }));
    expect(screen.getByText('connected, 1')).toBeInTheDocument();
    expect(invalidated).toContain('["drafts","w","one"]');
    expect(invalidated).toContain('["draft-summary"]');
    expect(invalidated).not.toContain('["drafts","w","two"]');
  });

  it('reads the list again when a sandbox comes, goes or changes', () => {
    setup();
    const [stream] = FakeEventSource.all;
    stream.say(snapshot());
    invalidated = [];
    stream.say(snapshot({ sandboxes: snapshot().sandboxes.slice(1) }));
    expect(invalidated).toContain('["sandboxes","w"]');
  });

  // What is on screen is from before the gateway went, and so are its errors.
  it('reads everything again when the gateway goes or comes back', () => {
    setup();
    const [stream] = FakeEventSource.all;
    stream.say(snapshot());
    invalidated = [];
    stream.say(snapshot({ connected: false }));
    expect(invalidated).toEqual(['everything']);
    invalidated = [];
    stream.say(snapshot());
    expect(invalidated).toEqual(['everything']);
  });

  it('has nothing to say while the stream is down, and comes back', () => {
    setup();
    const [first] = FakeEventSource.all;
    first.say(snapshot());
    // The browser reconnects by itself.
    first.fail(0);
    expect(screen.getByText('none')).toBeInTheDocument();
    expect(FakeEventSource.all).toHaveLength(1);
    // It gives up when it is refused, so we ask again.
    first.fail(FakeEventSource.CLOSED);
    act(() => jest.advanceTimersByTime(5_000));
    expect(FakeEventSource.all).toHaveLength(2);
    FakeEventSource.all[1].say(snapshot());
    expect(screen.getByText('connected, 0')).toBeInTheDocument();
  });

  it('is not thrown by a message it cannot read', () => {
    setup();
    FakeEventSource.all[0].say('{');
    expect(screen.getByText('none')).toBeInTheDocument();
  });

  it('closes the stream when it goes', () => {
    const { unmount } = setup();
    unmount();
    expect(FakeEventSource.all[0].readyState).toBe(2);
    jest.advanceTimersByTime(60_000);
    expect(FakeEventSource.all).toHaveLength(1);
  });
});
