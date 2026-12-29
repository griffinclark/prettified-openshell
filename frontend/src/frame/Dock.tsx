import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { useAuthConfig, useFeatureFlags } from '../api/auth';
import { useI18n } from '../i18n';
import { agentCommands } from './commands';
import { Icon, agentIcon } from './icons';
import ShellView from './ShellView';
import { useShells } from './shells';
import type { Shell } from './shells';
import useMenu from './useMenu';

// An agent the dock can open a shell beside.
export type DockAgent = {
  workspace: string;
  name: string;
  agent?: string;
  canOpen: boolean;
  isWaiting?: boolean;
};

const HEIGHT_KEY = 'openshell.dock.height';
const MIN_HEIGHT = 130;
const STEP = 24;

const storedHeight = (): number => {
  try {
    return Number(window.localStorage.getItem(HEIGHT_KEY)) || 240;
  } catch {
    return 240;
  }
};

const nameOf = (shell: Shell, mac: string) =>
  shell.target.kind === 'mac' ? mac : shell.target.name;

type DockProps = {
  agents: DockAgent[];
  // The agent the page shows: what the commands offered in the Mac's shell
  // are about.
  selected?: { workspace: string; name: string };
  onShow?: (workspace: string, name: string) => void;
};

const Dock: React.FC<DockProps> = ({ agents, selected, onShow }) => {
  const { t } = useI18n('agents');
  const features = useFeatureFlags();
  const place = useAuthConfig().data?.place ?? t('place.gateway');
  const { shells, current, isOpen, ...actions } = useShells();
  const { setOpen, select, end, openAgent, openMac } = actions;
  const [height, setHeight] = useState(storedHeight);
  const menu = useMenu();
  const tabs = useRef<HTMLDivElement>(null);
  const mac = t('place.thisMac');

  const hasShells = shells.length > 0;
  useEffect(() => {
    // Before the terminal gets it, which would type it.
    const toggle = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.code === 'Backquote' && hasShells) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(!isOpen);
      }
    };
    document.addEventListener('keydown', toggle, true);
    return () => document.removeEventListener('keydown', toggle, true);
  }, [hasShells, isOpen, setOpen]);

  if (!features.terminal) {
    return null;
  }

  const resize = (next: number) => {
    const most = Math.max(MIN_HEIGHT, window.innerHeight * 0.7);
    const bounded = Math.round(Math.min(most, Math.max(MIN_HEIGHT, next)));
    setHeight(bounded);
    try {
      window.localStorage.setItem(HEIGHT_KEY, String(bounded));
    } catch {
      // Not remembered; it still applies to this visit.
    }
  };
  const drag = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const grip = event.currentTarget;
    const bottom = grip.parentElement?.getBoundingClientRect().bottom ?? 0;
    const move = (moved: PointerEvent) => resize(bottom - moved.clientY);
    grip.setPointerCapture(event.pointerId);
    grip.addEventListener('pointermove', move);
    grip.addEventListener(
      'lostpointercapture',
      () => grip.removeEventListener('pointermove', move),
      { once: true },
    );
  };

  const moveTab = (event: React.KeyboardEvent, index: number) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const next = by && shells[index + by];
    if (next) {
      event.preventDefault();
      // A shell takes the focus when it comes up. Here it goes back to the
      // tabs, to go on from there.
      flushSync(() => select(next.id));
      tabs.current
        ?.querySelectorAll<HTMLElement>('[role=tab]')
        [index + by].focus();
    }
  };

  const isShown = isOpen && !!current;
  const unopened = agents.filter(
    ({ workspace, name }) =>
      !shells.some(({ id }) => id === `${workspace}/${name}`),
  );

  return (
    <section
      className={`os-dock ${isShown ? '' : 'os-shut'}`}
      style={isShown ? { height } : undefined}
      aria-label={t('shells.title')}
    >
      {isShown && (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <div
          className="os-grip"
          role="separator"
          aria-orientation="horizontal"
          aria-label={t('shells.resize')}
          aria-valuenow={height}
          aria-valuemin={MIN_HEIGHT}
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          onPointerDown={drag}
          onKeyDown={(event) => {
            const by = { ArrowUp: STEP, ArrowDown: -STEP }[event.key];
            if (by) {
              event.preventDefault();
              resize(height + by);
            }
          }}
        />
      )}
      <div className="os-dock-bar">
        {hasShells ? (
          <div
            className="os-shell-tabs"
            role="tablist"
            aria-label={t('shells.open')}
            ref={tabs}
          >
            {shells.map((shell, index) => {
              const name = nameOf(shell, mac);
              const agent = agents.find(
                (one) => `${one.workspace}/${one.name}` === shell.id,
              );
              const isCurrent = isShown && shell.id === current.id;
              return (
                <span
                  key={shell.id}
                  role="presentation"
                  className={`os-shell-tab ${isCurrent ? 'os-on' : ''}`}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isCurrent}
                    tabIndex={shell.id === current?.id ? 0 : -1}
                    onClick={() => select(shell.id)}
                    onKeyDown={(event) => moveTab(event, index)}
                  >
                    <Icon
                      name={
                        shell.target.kind === 'mac'
                          ? 'mac'
                          : agentIcon(agent?.agent)
                      }
                    />
                    {name}
                    {agent?.isWaiting && (
                      <i className="os-dot" title={t('list.waitingForYou')} />
                    )}
                  </button>
                  <button
                    type="button"
                    className="os-shell-close"
                    aria-label={t('shells.end', { name })}
                    title={t('shells.endShort')}
                    onClick={() => end(shell.id)}
                  >
                    <Icon name="close" />
                  </button>
                </span>
              );
            })}
          </div>
        ) : (
          <span className="os-mute os-dock-title">{t('shells.title')}</span>
        )}
        <div className="os-menu-anchor" ref={menu.anchor}>
          <button
            type="button"
            className="os-round os-bare"
            aria-label={t('shells.new')}
            title={t('shells.new')}
            {...menu.button}
          >
            <Icon name="plus" />
          </button>
          {menu.isOpen && (
            <div
              className="os-menu os-above"
              aria-label={t('shells.new')}
              {...menu.list}
            >
              <button
                type="button"
                role="menuitem"
                disabled={!features.desktop}
                onClick={() => openMac()}
              >
                <span>{mac}</span>
                <span className="os-mute">
                  {features.desktop
                    ? t('shells.macHint')
                    : t('shells.macNeedsApp')}
                </span>
              </button>
              {unopened.map(({ workspace, name, canOpen }) => (
                <button
                  key={`${workspace}/${name}`}
                  type="button"
                  role="menuitem"
                  disabled={!canOpen}
                  onClick={() => openAgent(workspace, name)}
                >
                  <span>{name}</span>
                  <span className="os-mute">
                    {canOpen
                      ? t('shells.agentHint', { place })
                      : t('shells.notRunning')}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
        {hasShells && (
          <button
            type="button"
            className="os-round os-bare os-dock-toggle"
            aria-label={isShown ? t('shells.hide') : t('shells.show')}
            title={isShown ? t('shells.hideHint') : t('shells.showHint')}
            onClick={() => setOpen(!isShown)}
          >
            <Icon name="down" />
          </button>
        )}
      </div>
      {shells.map((shell) => {
        const shown = isShown && shell.id === current.id;
        const { target } = shell;
        return (
          <div
            key={shell.id}
            className="os-shell"
            role="tabpanel"
            aria-label={nameOf(shell, mac)}
            hidden={!shown}
          >
            {target.kind === 'mac' ? (
              <div className="os-shell-note os-mac">
                <span>
                  <b>{t('shells.macTitle')}</b> {t('shells.macNote')}
                </span>
                {selected && (
                  <span className="os-shell-actions">
                    {t('shells.typeFor', { name: selected.name })}
                    {(['logs', 'join', 'requests'] as const).map((command) => (
                      <button
                        key={command}
                        type="button"
                        className="os-button"
                        onClick={() =>
                          openMac(
                            agentCommands(selected.workspace, selected.name)[
                              command
                            ],
                          )
                        }
                      >
                        {t(`shells.commands.${command}`)}
                      </button>
                    ))}
                  </span>
                )}
              </div>
            ) : (
              <div className="os-shell-note">
                <span>
                  <b>{t('shells.agentTitle')}</b>{' '}
                  {t('shells.agentNote', { place })}
                </span>
                {onShow &&
                  (selected?.name !== target.name ||
                    selected.workspace !== target.workspace) && (
                    <span className="os-shell-actions">
                      <button
                        type="button"
                        className="os-button"
                        onClick={() => onShow(target.workspace, target.name)}
                      >
                        {t('shells.showAgent', { name: target.name })}
                      </button>
                    </span>
                  )}
              </div>
            )}
            <ShellView shell={shell} isShown={shown} />
          </div>
        );
      })}
    </section>
  );
};

export default Dock;
