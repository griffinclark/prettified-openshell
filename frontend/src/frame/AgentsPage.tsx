import { useRef, useState } from 'react';
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';

import { useAuthConfig, useFeatureFlags } from '../api/auth';
import { useSandboxes } from '../api/sandboxes';
import { useI18n } from '../i18n';
import type { Sandbox } from '../types';
import { formatAge } from '../utils/formatters';
import {
  canResumeSandbox,
  canStartSandbox,
  canStopSandbox,
} from '../utils/sandboxLifecycle';
import { sandboxPath, workspacePath } from '../utils/workspaceNames';
import { agentName, agentState } from './agent';
import AgentDetail from './AgentDetail';
import { Icon, agentIcon } from './icons';
import { useShells } from './shells';
import useLifecycle from './useLifecycle';
import useWaiting from './useWaiting';
import type { Waiting } from './useWaiting';

// Below this the list and the agent take turns: frame.css has the same.
const NARROW = 760;

const newestFirst = (a: Sandbox, b: Sandbox) =>
  b.metadata.createdAtMs - a.metadata.createdAtMs ||
  a.metadata.name.localeCompare(b.metadata.name);

type T = ReturnType<typeof useI18n>['t'];

const lineOf = (t: T, sandbox: Sandbox, waiting?: Waiting): string => {
  const { phase, exitCode } = sandbox.status;
  switch (agentState(sandbox, waiting?.count ?? 0)) {
    case 'waiting':
      return waiting?.count === 1 && waiting.first
        ? t(waiting.first.caution ? 'state.wantsCloser' : 'state.wants', {
            host: waiting.first.host,
          })
        : t('state.waiting', { count: waiting?.count });
    case 'running':
      return t('state.running', {
        age: formatAge(sandbox.metadata.createdAtMs),
      });
    case 'finished':
      return exitCode
        ? t('state.finishedWith', { code: exitCode })
        : t('state.finished');
    case 'failed':
      return exitCode
        ? t('state.failedWith', { code: exitCode })
        : t('state.failed');
    case 'stopped':
      return phase === 'SUSPENDED' ? t('state.suspended') : t('state.stopped');
    case 'changing':
      return phase === 'DELETING'
        ? t('state.deleting')
        : phase === 'STOPPING' || phase === 'SUSPENDING'
          ? t('state.stopping')
          : t('state.changing');
    default:
      return t('state.unknown');
  }
};

type RowProps = {
  sandbox: Sandbox;
  workspace: string;
  waiting?: Waiting;
  isSelected: boolean;
  onMove: (by: number) => void;
};

const Row: React.FC<RowProps> = ({
  sandbox,
  workspace,
  waiting,
  isSelected,
  onMove,
}) => {
  const { t } = useI18n('agents');
  const { terminal } = useFeatureFlags();
  const { openAgent } = useShells();
  const { start, stop, resume, runAgain } = useLifecycle(workspace);
  const { name } = sandbox.metadata;
  const { phase } = sandbox.status;
  const agent = agentName(sandbox);
  const state = agentState(sandbox, waiting?.count ?? 0);
  const isFinished = phase === 'COMPLETED';
  const canStart =
    isFinished || canStartSandbox(phase) || canResumeSandbox(phase);

  return (
    <li className={`os-row ${isSelected ? 'os-on' : ''}`}>
      <Link
        to={sandboxPath(workspace, name)}
        className="os-row-main"
        data-agent={name}
        aria-current={isSelected || undefined}
        onKeyDown={(event) => {
          const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
          if (by) {
            event.preventDefault();
            onMove(by);
          }
        }}
      >
        <span
          className={`os-tile os-is-${state}`}
          data-agent-kind={agent ?? 'none'}
        >
          <Icon name={agentIcon(agent)} />
        </span>
        <span className="os-row-text">
          <b>{name}</b>
          <span className={state === 'waiting' ? 'os-ask' : 'os-mute'}>
            {lineOf(t, sandbox, waiting)}
          </span>
        </span>
      </Link>
      <span className="os-row-actions">
        {terminal && phase === 'READY' && (
          <button
            type="button"
            aria-label={t('list.openShellIn', { name })}
            title={t('list.openShell')}
            onClick={() => openAgent(workspace, name)}
          >
            <Icon name="terminal" />
          </button>
        )}
        {canStart ? (
          <button
            type="button"
            aria-label={t(isFinished ? 'list.runAgain' : 'list.start', {
              name,
            })}
            title={t(isFinished ? 'detail.runAgain' : 'detail.start')}
            onClick={() => {
              if (isFinished) {
                runAgain(name);
              } else if (canStartSandbox(phase)) {
                start(name);
              } else {
                resume(name);
              }
            }}
          >
            <Icon name="play" />
          </button>
        ) : (
          canStopSandbox(phase) && (
            <button
              type="button"
              aria-label={t('list.stop', { name })}
              title={t('detail.stop')}
              onClick={() => stop(name)}
            >
              <Icon name="stop" />
            </button>
          )
        )}
      </span>
    </li>
  );
};

// The agents of a workspace, and beside them the one that is selected.
const AgentsPage: React.FC = () => {
  const { t } = useI18n('agents');
  const { workspace = '', sandbox: selected } = useParams<{
    workspace: string;
    sandbox: string;
  }>();
  const navigate = useNavigate();
  const gone = (useLocation().state as { gone?: string } | null)?.gone;
  const place = useAuthConfig().data?.place ?? t('place.gateway');
  const sandboxes = useSandboxes(workspace);
  const waiting = useWaiting(workspace);
  const [query, setQuery] = useState<string>();
  const list = useRef<HTMLUListElement>(null);

  const all = [...(sandboxes.data ?? [])].sort(newestFirst);
  const wanted = (query ?? '').trim().toLowerCase();
  const shown = all.filter((sandbox) =>
    `${sandbox.metadata.name} ${agentName(sandbox) ?? ''}`
      .toLowerCase()
      .includes(wanted),
  );
  const stateOf = (sandbox: Sandbox) =>
    agentState(sandbox, waiting.get(sandbox.metadata.name)?.count ?? 0);
  const waitingCount = all.filter((one) => stateOf(one) === 'waiting').length;
  const runningCount = all.filter((one) =>
    ['running', 'waiting'].includes(stateOf(one)),
  ).length;

  // An agent that was just deleted can still be in the list.
  const staying = all.filter(
    ({ metadata, status }) =>
      metadata.name !== gone && status.phase !== 'DELETING',
  );
  if (!selected && staying.length > 0 && window.innerWidth > NARROW) {
    const first =
      staying.find((one) => stateOf(one) === 'waiting') ?? staying[0];
    return (
      <Navigate to={sandboxPath(workspace, first.metadata.name)} replace />
    );
  }

  const move = (from: string, by: number) => {
    const index = shown.findIndex(({ metadata }) => metadata.name === from);
    const next = shown[index + by]?.metadata.name;
    if (next) {
      navigate(sandboxPath(workspace, next));
      list.current
        ?.querySelector<HTMLElement>(`[data-agent="${CSS.escape(next)}"]`)
        ?.focus();
    }
  };
  const newAgent = `${workspacePath(workspace)}/create-sandbox`;
  const closeFind = () => setQuery(undefined);

  return (
    <div className={`os-agents ${selected ? 'os-has-selection' : ''}`}>
      <section className="os-list" aria-label={t('list.title')}>
        <div className="os-top">
          {query === undefined ? (
            <div className="os-heading">
              <h1>{t('list.title')}</h1>
              {sandboxes.data && (
                <p className="os-mute">
                  {t(waitingCount ? 'list.summary' : 'list.summaryQuiet', {
                    running: runningCount,
                    waiting: waitingCount,
                  })}
                </p>
              )}
            </div>
          ) : (
            <input
              type="search"
              className="os-heading"
              aria-label={t('list.find')}
              placeholder={t('list.find')}
              value={query}
              // The user has just asked for this field.
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => event.key === 'Escape' && closeFind()}
            />
          )}
          <Link
            to={newAgent}
            className="os-round"
            aria-label={t('list.new')}
            title={t('list.new')}
            data-testid="new-agent"
          >
            <Icon name="plus" />
          </Link>
          <button
            type="button"
            className="os-round"
            aria-label={
              query === undefined ? t('list.find') : t('list.closeFind')
            }
            title={query === undefined ? t('list.find') : t('list.closeFind')}
            onClick={() => (query === undefined ? setQuery('') : closeFind())}
          >
            <Icon name={query === undefined ? 'find' : 'close'} />
          </button>
        </div>
        <div className="os-scroll">
          {sandboxes.isError && !sandboxes.data && (
            <div className="os-note os-bad" role="alert">
              <p>
                {t('list.failedToLoad')}: {(sandboxes.error as Error).message}
              </p>
              <button
                type="button"
                className="os-button"
                onClick={() => void sandboxes.refetch()}
              >
                {t('list.retry')}
              </button>
            </div>
          )}
          {sandboxes.data && all.length === 0 && (
            <div className="os-empty">
              <h2>{t('list.empty')}</h2>
              <p>{t('list.emptyBody')}</p>
              <Link to={newAgent} className="os-button os-primary">
                {t('list.new')}
              </Link>
            </div>
          )}
          {all.length > 0 && (
            <>
              <h2 className="os-place">
                <b>{place}</b>
                <Link to="?view=table">{t('list.asTable')}</Link>
              </h2>
              {shown.length === 0 && (
                <p className="os-mute os-pad">{t('list.none')}</p>
              )}
              <ul ref={list}>
                {shown.map((sandbox) => {
                  const { name } = sandbox.metadata;
                  return (
                    <Row
                      key={name}
                      sandbox={sandbox}
                      workspace={workspace}
                      waiting={waiting.get(name)}
                      isSelected={name === selected}
                      onMove={(by) => move(name, by)}
                    />
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </section>
      {selected ? (
        <AgentDetail
          key={`${workspace}/${selected}`}
          workspace={workspace}
          name={selected}
        />
      ) : (
        <section className="os-detail">
          <p className="os-mute os-center">{t('detail.pick')}</p>
        </section>
      )}
    </div>
  );
};

export default AgentsPage;
