import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import type { TerminalEnd } from '../../utils/terminal';

type Session = {
  path: string;
  typed: string[];
  closed: boolean;
  onOpen: () => void;
  onOutput: () => void;
  onEnd: (end: TerminalEnd) => void;
};
const mockSessions: Session[] = [];
jest.mock('../../utils/terminal', () => ({
  openTerminal: (options: Session) => {
    const session: Session = { ...options, typed: [], closed: false };
    mockSessions.push(session);
    const input = document.createElement('textarea');
    input.setAttribute('aria-label', 'typing');
    (options as unknown as { element: HTMLElement }).element.append(input);
    return {
      terminal: { focus: () => input.focus(), options: {} },
      type: (text: string) => session.typed.push(text),
      close: () => {
        session.closed = true;
      },
    };
  },
}));

let mockFeatures = { terminal: true, desktop: true };
jest.mock('../../api/auth', () => ({
  useFeatureFlags: () => mockFeatures,
  useAuthConfig: () => ({ data: { place: 'This Mac' } }),
}));
let mockAllowed = true;
let mockLost = false;
jest.mock('../../api/client', () => ({
  get: () =>
    mockLost
      ? Promise.reject(new Error('no answer'))
      : Promise.resolve({ allowed: mockAllowed }),
}));

import Dock from '../Dock';
import { ShellsProvider, useShells } from '../shells';

const Openers = () => {
  const { openAgent, openMac } = useShells();
  return (
    <>
      <button onClick={() => openAgent('w', 'one')}>open one</button>
      <button onClick={() => openAgent('w', 'two')}>open two</button>
      <button onClick={() => openMac('openshell logs one --tail')}>type</button>
      <button onClick={() => openMac('rm x\n')}>type a line break</button>
    </>
  );
};
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ShellsProvider>
        <Openers />
        <Dock agents={[{ workspace: 'w', name: 'one', canOpen: true }]} />
      </ShellsProvider>
    </QueryClientProvider>,
  );
const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole('button', { name }));
const tabs = () => screen.getAllByRole('tab').map((tab) => tab.textContent);
const settle = async () => {
  await act(() => jest.advanceTimersByTimeAsync(2_000));
};

describe('Dock', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    window.localStorage.clear();
    mockSessions.length = 0;
    mockAllowed = true;
    mockFeatures = { terminal: true, desktop: true };
    delete (window as { webkit?: unknown }).webkit;
  });
  afterEach(() => jest.useRealTimers());

  it('is not there where terminals are switched off', () => {
    mockFeatures = { terminal: false, desktop: false };
    show();
    expect(screen.queryByRole('region', { name: 'Shells' })).toBeNull();
  });

  it('opens one shell per agent, and goes back to it when asked again', () => {
    show();
    press('open one');
    press('open two');
    expect(tabs()).toEqual(['one', 'two']);
    expect(mockSessions.map((s) => s.path)).toEqual([
      '/api/v1/workspaces/w/sandboxes/one/terminal?start=message',
      '/api/v1/workspaces/w/sandboxes/two/terminal?start=message',
    ]);
    press('open one');
    expect(mockSessions).toHaveLength(2);
    expect(screen.getByRole('tab', { name: 'one' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('goes from tab to tab with the arrow keys, and stays out of the shells', () => {
    show();
    press('open one');
    press('open two');
    press('type');
    const tab = (name: string) => screen.getByRole('tab', { name });
    tab('This Mac').focus();
    fireEvent.keyDown(tab('This Mac'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tab('two'));
    fireEvent.keyDown(tab('two'), { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(tab('one'));
    expect(tab('one')).toHaveAttribute('aria-selected', 'true');
    // Opening one, or going to it, is for typing in it.
    press('open two');
    expect(document.activeElement?.tagName).toBe('TEXTAREA');
  });

  it('keeps shells running while the dock is hidden, and ends one on request', () => {
    show();
    press('open one');
    press('Hide shells');
    expect(mockSessions[0].closed).toBe(false);
    press('Show shells');
    press('End the one shell');
    expect(mockSessions[0].closed).toBe(true);
    expect(screen.queryByRole('tab')).toBeNull();
  });

  it('hides and shows with Control and backtick, also from inside a shell', () => {
    show();
    press('open one');
    const seen = jest.fn();
    const panel = screen.getByRole('tabpanel');
    panel.addEventListener('keydown', seen);
    fireEvent.keyDown(panel, { ctrlKey: true, code: 'Backquote' });
    expect(seen).not.toHaveBeenCalled();
    expect(
      screen.getByRole('button', { name: 'Show shells' }),
    ).toBeInTheDocument();
    fireEvent.keyDown(document.body, { ctrlKey: true, code: 'Backquote' });
    expect(
      screen.getByRole('button', { name: 'Hide shells' }),
    ).toBeInTheDocument();
  });

  it.each<[TerminalEnd, string]>([
    [{ kind: 'exited', code: 3 }, 'The shell ended with exit code 3.'],
    [{ kind: 'refused', reason: 'not ready' }, 'not ready'],
    [{ kind: 'cut' }, 'The connection was lost.'],
  ])('says how a shell ended (%j) and starts it again', (end, said) => {
    show();
    press('open one');
    act(() => mockSessions[0].onEnd(end));
    expect(screen.getByText(new RegExp(said))).toBeInTheDocument();
    press('Start again');
    expect(mockSessions).toHaveLength(2);
    expect(screen.queryByText(new RegExp(said))).toBeNull();
  });

  it('types a command in the Mac’s shell once there is a prompt, and never runs it', async () => {
    show();
    press('type');
    await settle();
    const [mac] = mockSessions;
    expect(mac.path).toBe('/api/v1/local-shell/terminal');
    act(() => mac.onOpen());
    expect(mac.typed).toEqual([]);
    act(() => mac.onOutput());
    await settle();
    expect(mac.typed).toEqual(['openshell logs one --tail']);
    // The next one goes straight in.
    press('type');
    expect(mac.typed).toHaveLength(2);
  });

  it('does not type what would run by itself', async () => {
    show();
    press('type a line break');
    await settle();
    act(() => mockSessions[0]?.onOutput());
    await settle();
    expect(mockSessions.flatMap((s) => s.typed)).toEqual([]);
  });

  it('asks the app, not the page, to turn the Mac’s shell on', async () => {
    mockAllowed = false;
    const postMessage = jest.fn();
    Object.assign(window, {
      webkit: { messageHandlers: { native: { postMessage } } },
    });
    show();
    press('New shell');
    fireEvent.click(screen.getByRole('menuitem', { name: /^This Mac/ }));
    await settle();
    expect(mockSessions).toHaveLength(0);
    press('Turn on…');
    expect(postMessage).toHaveBeenCalledWith({ type: 'allow-shell' });
    // The server says when the user has said yes.
    mockAllowed = true;
    await settle();
    await settle();
    expect(mockSessions).toHaveLength(1);
  });

  it('says that the Mac’s shell needs the app where there is none', () => {
    mockFeatures = { terminal: true, desktop: false };
    show();
    press('New shell');
    const item = screen.getByRole('menuitem', { name: /^This Mac/ });
    expect(item).toBeDisabled();
    expect(within(item).getByText(/Mac app/)).toBeInTheDocument();
  });

  it('moves between tabs with the arrow keys', () => {
    show();
    press('open one');
    press('open two');
    fireEvent.keyDown(screen.getByRole('tab', { name: 'two' }), {
      key: 'ArrowLeft',
    });
    expect(screen.getByRole('tab', { name: 'one' })).toHaveFocus();
    expect(screen.getByRole('tab', { name: 'one' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('says so when it cannot tell whether the shell on this Mac is on', async () => {
    mockLost = true;
    show();
    press('type');
    expect(await screen.findByRole('alert')).toHaveTextContent('no answer');
    expect(mockSessions).toHaveLength(0);
    mockLost = false;
  });
});
