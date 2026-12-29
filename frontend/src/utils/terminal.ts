import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';

import { getApiBasePath } from '../api/client';
import { TERMINAL_FONT_SIZE } from '../constants';
import { textOf } from '../i18n';

// The terminal draws on a canvas, which takes literal colours and not the
// stylesheet's: the same as in src/frame/frame.css. The ANSI colours are
// xterm's own, which are made for a dark background.
export const TERMINAL_THEME = {
  background: '#111618',
  foreground: '#e3e8e9',
  cursor: '#4cc3d2',
  selectionBackground: '#17697a',
};

// How a session ended. A session that ran closes with its exit code as the
// reason, and one that was refused closes with why. cut is a socket that
// closed without a word: a proxy that timed out, a BFF that went away, a
// network that dropped.
export type TerminalEnd =
  | { kind: 'exited'; code: number }
  | { kind: 'refused'; reason: string }
  | { kind: 'cut' };

type TerminalOptions = {
  element: HTMLElement;
  // The API path, with whatever query it needs but the size.
  path: string;
  // Sent as the first frame.
  start?: object;
  fontSize?: number;
  onOpen: () => void;
  onOutput?: () => void;
  // The connection failed. onEnd follows.
  onError?: () => void;
  onEnd: (end: TerminalEnd) => void;
};

export type OpenTerminal = {
  terminal: Terminal;
  // Types a text as if on the keyboard.
  type: (text: string) => void;
  // Closes the socket and takes the terminal off the page. Nothing is
  // reported afterwards.
  close: () => void;
};

// Opens a web address that a program printed, in a window of its own. One of
// the app's own is not opened: it would move the app, or act in it.
const openLink = (uri: string): void => {
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return;
  }
  if (/^https?:$/.test(url.protocol) && url.origin !== window.location.origin) {
    window.open(url.href, '_blank', 'noopener');
  }
};

// Opens a terminal in an element and connects it to a session of the BFF.
export const openTerminal = ({
  element,
  path,
  start,
  fontSize = TERMINAL_FONT_SIZE,
  onOpen,
  onOutput,
  onError,
  onEnd,
}: TerminalOptions): OpenTerminal => {
  const terminal = new Terminal({
    cursorBlink: false,
    fontSize,
    lineHeight: 1.35,
    letterSpacing: 0,
    // The second row has the symbols that many prompts are drawn with, for
    // those who installed them. No browser asks for them.
    fontFamily:
      'ui-monospace, SFMono-Regular, Menlo, Consolas, ' +
      '"Symbols Nerd Font Mono", "JetBrainsMono Nerd Font Mono", "JetBrainsMonoNL NFM", "MesloLGS NF", "Hack Nerd Font Mono", ' +
      'monospace',
    theme: TERMINAL_THEME,
    // A link with a text of its own, which need not say where it goes.
    linkHandler: {
      activate: (_event, uri) => {
        if (
          window.confirm(textOf('agents:shells.openLink', { address: uri }))
        ) {
          openLink(uri);
        }
      },
    },
  });
  const fitAddon = new FitAddon();
  terminal.loadAddon(fitAddon);
  terminal.loadAddon(new WebLinksAddon((_event, uri) => openLink(uri)));
  terminal.open(element);
  fitAddon.fit();

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = `${path.includes('?') ? '&' : '?'}cols=${terminal.cols}&rows=${terminal.rows}`;
  const ws = new WebSocket(
    `${protocol}//${window.location.host}${getApiBasePath()}${path}${query}`,
  );
  // A session that was replaced must not report into the one that replaced it.
  let current = true;
  ws.binaryType = 'arraybuffer';

  const send = (data: string | Uint8Array<ArrayBuffer>) => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(data);
    }
  };
  const type = (text: string) => send(new TextEncoder().encode(text));

  ws.onopen = () => {
    if (!current) {
      return;
    }
    if (start) {
      ws.send(JSON.stringify(start));
    }
    onOpen();
  };
  ws.onmessage = (event) => {
    if (current && event.data instanceof ArrayBuffer) {
      terminal.write(new Uint8Array(event.data));
      onOutput?.();
    }
  };
  ws.onclose = ({ reason }) => {
    if (!current) {
      return;
    }
    if (!reason) {
      onEnd({ kind: 'cut' });
    } else if (/^-?\d+$/.test(reason)) {
      onEnd({ kind: 'exited', code: parseInt(reason, 10) });
    } else {
      onEnd({ kind: 'refused', reason });
    }
  };
  ws.onerror = () => {
    if (current) {
      onError?.();
    }
  };

  terminal.onData(type);
  terminal.onResize(({ cols, rows }) =>
    send(JSON.stringify({ type: 'resize', cols, rows })),
  );
  const resizeObserver = new ResizeObserver(() => fitAddon.fit());
  resizeObserver.observe(element);

  return {
    terminal,
    type,
    close: () => {
      current = false;
      resizeObserver.disconnect();
      ws.close();
      terminal.dispose();
    },
  };
};
