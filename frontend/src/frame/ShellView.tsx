import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { get } from '../api/client';
import { useI18n } from '../i18n';
import { openTerminal } from '../utils/terminal';
import type { OpenTerminal, TerminalEnd } from '../utils/terminal';
import { tellNative } from './native';
import { useShells } from './shells';
import type { Shell } from './shells';

// Bash where the image has it, else the shell every image has.
const AGENT_SHELL = {
  type: 'start',
  command: [
    '/bin/sh',
    '-c',
    'command -v bash >/dev/null 2>&1 && exec bash; exec sh',
  ],
};

// A shell prints its greeting in pieces. Its prompt is there when it has been
// quiet this long.
const PROMPT_QUIET_MS = 400;
// How often to look whether the user allowed the Mac's shell in the app.
const ALLOWED_POLL_MS = 1_000;

const Session: React.FC<{ shell: Shell; isShown: boolean }> = ({
  shell,
  isShown,
}) => {
  const { t } = useI18n('agents');
  const { setMacTyper } = useShells();
  const element = useRef<HTMLDivElement>(null);
  const session = useRef<OpenTerminal>();
  const [attempt, setAttempt] = useState(0);
  const [end, setEnd] = useState<TerminalEnd>();
  const { target } = shell;
  const isMac = target.kind === 'mac';
  const path =
    target.kind === 'mac'
      ? '/api/v1/local-shell/terminal'
      : `/api/v1/workspaces/${encodeURIComponent(target.workspace)}/sandboxes/${encodeURIComponent(target.name)}/terminal?start=message`;

  useEffect(() => {
    if (!element.current) {
      return undefined;
    }
    let quiet: ReturnType<typeof setTimeout> | undefined;
    let hasPrompt = false;
    const opened = openTerminal({
      element: element.current,
      path,
      start: isMac ? undefined : AGENT_SHELL,
      fontSize: 12.5,
      onOpen: () => undefined,
      onOutput: () => {
        if (isMac && !hasPrompt) {
          clearTimeout(quiet);
          quiet = setTimeout(() => {
            hasPrompt = true;
            setMacTyper(opened.type);
          }, PROMPT_QUIET_MS);
        }
      },
      onEnd: (ended) => {
        clearTimeout(quiet);
        if (isMac) {
          setMacTyper(undefined);
        }
        setEnd(ended);
      },
    });
    session.current = opened;
    return () => {
      clearTimeout(quiet);
      if (isMac) {
        setMacTyper(undefined);
      }
      opened.close();
    };
  }, [path, isMac, attempt, setMacTyper]);

  useEffect(() => {
    if (isShown) {
      session.current?.terminal.focus();
    }
  }, [isShown, attempt]);

  return (
    <>
      <div ref={element} className="os-terminal" data-testid="shell" />
      {end && (
        <div className="os-shell-end" role="status">
          <span>
            {end.kind === 'cut' && t('shells.cut')}
            {end.kind === 'refused' && end.reason}
            {end.kind === 'exited' &&
              (end.code === 0
                ? t('shells.ended')
                : t('shells.endedWith', { code: end.code }))}
          </span>
          <button
            type="button"
            className="os-button"
            onClick={() => {
              setEnd(undefined);
              setAttempt(attempt + 1);
            }}
          >
            {t('shells.again')}
          </button>
        </div>
      )}
    </>
  );
};

// The Mac's shell reaches everything its user does, so it stays off until
// they turn it on, in a dialog of the app that the page cannot answer.
const MacConsent: React.FC = () => {
  const { t } = useI18n('agents');
  const { end } = useShells();
  return (
    <div className="os-consent">
      <h2>{t('shells.macConsent.title')}</h2>
      <p>{t('shells.macConsent.body')}</p>
      <div className="os-buttons">
        <button
          type="button"
          className="os-button os-primary"
          onClick={() => tellNative({ type: 'allow-shell' })}
        >
          {t('shells.macConsent.turnOn')}
        </button>
        <button type="button" className="os-button" onClick={() => end('mac')}>
          {t('shells.macConsent.notNow')}
        </button>
      </div>
    </div>
  );
};

const MacSession: React.FC<{ shell: Shell; isShown: boolean }> = (props) => {
  const { t } = useI18n('agents');
  const status = useQuery({
    queryKey: ['local-shell'],
    queryFn: () => get<{ allowed: boolean }>('/api/v1/local-shell'),
    refetchInterval: ALLOWED_POLL_MS,
    retry: false,
  });
  if (!status.data) {
    return status.isError ? (
      <p className="os-consent os-bad" role="alert">
        {t('shells.macFailed', { message: status.error.message })}
      </p>
    ) : null;
  }
  return status.data.allowed ? <Session {...props} /> : <MacConsent />;
};

const ShellView: React.FC<{ shell: Shell; isShown: boolean }> = (props) =>
  props.shell.target.kind === 'mac' ? (
    <MacSession {...props} />
  ) : (
    <Session {...props} />
  );

export default ShellView;
