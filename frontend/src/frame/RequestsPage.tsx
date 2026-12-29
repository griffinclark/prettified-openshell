import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useFeatureFlags } from '../api/auth';
import { useI18n } from '../i18n';
import type { DraftSandboxSummary } from '../types';
import { sandboxPath } from '../utils/workspaceNames';
import AgentRequests from './AgentRequests';
import { useLive } from './live';
import useWaitingAgents from './useWaitingAgents';

// What needs a closer look first, then what was asked for last.
const byUrgency = (a: DraftSandboxSummary, b: DraftSandboxSummary) =>
  Number(b.hasSecurityFlags) - Number(a.hasSecurityFlags) ||
  b.latestDraftMs - a.latestDraftMs;

type Agent = { workspace: string; name: string };
const keyOf = ({ workspace, name }: Agent) => `${workspace}/${name}`;

// Every request that waits for the user, wherever its agent runs.
const RequestsPage: React.FC = () => {
  const { t } = useI18n('agents');
  const { t: tCommon } = useI18n('common');
  const { draftPolicy } = useFeatureFlags();
  const { agents, total, isLoading, error, failedWorkspaces } =
    useWaitingAgents();
  // The summary counts what finished and stopped agents left behind too; the
  // live feed knows who still waits for an answer.
  const live = useLive();
  const waitingCount = live ? live.requests.length : total;
  const isHeldUp = ({ workspace, sandboxName }: DraftSandboxSummary) =>
    !live ||
    live.requests.some(
      (one) => one.workspace === workspace && one.sandbox === sandboxName,
    );
  // An agent stays on the page once it was there, and where it was: its last
  // request goes from the summary with the answer, and the answer can still be
  // taken back. Only the live feed's first word puts them in order again.
  const [shown, setShown] = useState<Agent[]>([]);
  const [isOrdered, setOrdered] = useState(false);
  const startOver = live !== undefined && !isOrdered;
  const kept = startOver ? [] : shown;
  const known = new Set(kept.map(keyOf));
  const added = agents
    .filter((one) => !one.unavailable && one.workspace)
    .sort(
      (a, b) => Number(isHeldUp(b)) - Number(isHeldUp(a)) || byUrgency(a, b),
    )
    .map(({ workspace, sandboxName }) => ({ workspace, name: sandboxName }))
    .filter((one) => !known.has(keyOf(one)));
  if (startOver) {
    setOrdered(true);
  }
  if (added.length > 0) {
    setShown([...kept, ...added]);
  }

  // One that was deleted has nothing left to answer or to take back.
  const exists = ({ workspace, name }: Agent) =>
    !live?.connected ||
    live.sandboxes.some(
      (one) => one.workspace === workspace && one.name === name,
    );
  const unread = new Set([
    ...agents
      .filter((one) => one.unavailable)
      .map(({ workspace, sandboxName }) =>
        keyOf({ workspace, name: sandboxName }),
      ),
    ...(live?.sandboxes ?? []).filter((one) => one.unreadable).map(keyOf),
  ]).size;
  const isSure =
    draftPolicy &&
    !isLoading &&
    !error &&
    unread === 0 &&
    failedWorkspaces.length === 0;

  return (
    <div className="os-page os-requests">
      <div className="os-top">
        <div className="os-heading">
          <h1>{tCommon('nav.proposals')}</h1>
          {waitingCount > 0 && (
            <p className="os-mute">
              {t('request.waiting', { count: waitingCount })}
            </p>
          )}
        </div>
      </div>
      <div className="os-body">
        {!draftPolicy && <p className="os-note">{t('request.switchedOff')}</p>}
        {(error || failedWorkspaces.length > 0) && (
          <p className="os-note os-bad" role="alert">
            {error
              ? t('request.failedToLoad', { message: error.message })
              : t('request.failedWorkspaces', {
                  workspaces: failedWorkspaces.join(', '),
                })}
          </p>
        )}
        {unread > 0 && (
          <p className="os-note">{t('request.unread', { count: unread })}</p>
        )}
        {isSure && total === 0 && (
          <div className="os-empty">
            <h2>{t('request.none')}</h2>
            <p>{t('request.noneBody')}</p>
          </div>
        )}
        {shown.filter(exists).map((agent) => (
          <section key={keyOf(agent)} aria-label={agent.name}>
            <h2>
              <Link to={sandboxPath(agent.workspace, agent.name)}>
                {agent.name}
              </Link>
            </h2>
            <AgentRequests {...agent} />
          </section>
        ))}
      </div>
    </div>
  );
};

export default RequestsPage;
