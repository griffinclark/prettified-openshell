const mockLinks = jest.fn();
const mockTerminal = jest.fn();
jest.mock('@xterm/addon-web-links', () => ({ WebLinksAddon: mockLinks }));
jest.mock('@xterm/addon-fit', () => ({
  FitAddon: jest.fn(() => ({ fit: jest.fn() })),
}));
jest.mock('@xterm/xterm', () => ({
  Terminal: mockTerminal.mockImplementation(() => ({
    loadAddon: jest.fn(),
    open: jest.fn(),
    onData: jest.fn(),
    onResize: jest.fn(),
    dispose: jest.fn(),
  })),
}));

import { openTerminal } from '../terminal';

type Follow = (event: MouseEvent, uri: string) => void;

describe('links in a terminal', () => {
  const opened = jest.fn();
  const click = {} as MouseEvent;
  let follow: Follow;
  let followNamed: Follow;

  beforeEach(() => {
    jest.clearAllMocks();
    window.open = opened;
    window.confirm = jest.fn(() => true);
    global.WebSocket = jest.fn(() => ({ close: jest.fn() })) as never;
    global.ResizeObserver = jest.fn(() => ({
      observe: jest.fn(),
      disconnect: jest.fn(),
    })) as never;
    openTerminal({
      element: document.createElement('div'),
      path: '/x',
      onOpen: jest.fn(),
      onEnd: jest.fn(),
    });
    [follow] = mockLinks.mock.lastCall;
    followNamed = mockTerminal.mock.lastCall[0].linkHandler.activate;
  });

  // The Mac app hands a window with an address to the browser, and knows no
  // window that gets its address later.
  it('open with their address', () => {
    follow(click, 'https://github.com/login/device');
    expect(opened).toHaveBeenCalledWith(
      'https://github.com/login/device',
      '_blank',
      'noopener',
    );
  });

  // A program prints them: they are not for moving the app itself about.
  it.each([
    `${window.location.origin}/api/v1/logout`,
    'javascript:alert(1)',
    'file:///etc/passwd',
    'not a link',
  ])('do not open %s', (uri) => {
    follow(click, uri);
    followNamed(click, uri);
    expect(opened).not.toHaveBeenCalled();
  });

  it('show their address first when their text can say another', () => {
    jest.mocked(window.confirm).mockReturnValueOnce(false);
    followNamed(click, 'https://evil.example/');
    expect(opened).not.toHaveBeenCalled();
    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringContaining('https://evil.example/'),
    );
    followNamed(click, 'https://good.example/');
    expect(opened).toHaveBeenCalledTimes(1);
  });
});
