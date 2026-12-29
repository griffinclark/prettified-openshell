import { useState } from 'react';
import { Link } from 'react-router-dom';

import { useDraftPolicy } from '../api/policy';
import { useSandboxLogs } from '../api/sandboxes';
import { useI18n } from '../i18n';
import type { Sandbox } from '../types';
import { sandboxPath } from '../utils/workspaceNames';
import { activityOf } from './activity';
import type { Activity } from './activity';
import { Icon } from './icons';
import type { IconName } from './icons';

// What the server keeps of a sandbox's log is bounded; this is enough for a
// few hours of an agent that is busy.
const LINES = 1_000;
const PAGE = 30;

const ICON: Record<Activity['kind'], IconName> = {
  reached: 'globe',
  blocked: 'blocked',
  allowed: 'check',
  denied: 'blocked',
};

// The time alone for today, and the day with it before that.
const timeText = (ms: number): string => {
  const time = new Date(ms);
  const isToday = time.toDateString() === new Date().toDateString();
  return time.toLocaleString(undefined, {
    ...(!isToday && { month: 'short', day: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit',
  });
};

// What happened between the agent and the outside, newest first.
const ActivityView: React.FC<{ workspace: string; sandbox: Sandbox }> = ({
  workspace,
  sandbox,
}) => {
  const { t } = useI18n('agents');
  const { name, createdAtMs } = sandbox.metadata;
  const logs = useSandboxLogs(workspace, name, { lines: LINES }, true);
  const drafts = useDraftPolicy(workspace, name);
  const [limit, setLimit] = useState(PAGE);
  const items = activityOf(logs.data?.logs ?? [], drafts.data?.chunks ?? []);

  const textOf = ({ kind, host, program }: Activity): string => {
    switch (kind) {
      case 'reached':
        return program
          ? t('activity.reachedBy', { program, host })
          : t('activity.reached', { host });
      case 'blocked':
        return program
          ? t('activity.blockedBy', { program, host })
          : t('activity.blocked', { host });
      case 'allowed':
        return program
          ? t('activity.allowedFor', { program, host })
          : t('activity.allowed', { host });
      default:
        return program
          ? t('activity.deniedFor', { program, host })
          : t('activity.denied', { host });
    }
  };

  return (
    <>
      <div className="os-title-row">
        <h2>{t('activity.title')}</h2>
        <Link to={`${sandboxPath(workspace, name)}/details?tab=logs`}>
          {t('activity.log')}
        </Link>
      </div>
      {logs.isError && !logs.data && (
        <p className="os-note os-bad" role="alert">
          {t('activity.failed', { message: (logs.error as Error).message })}{' '}
          <button
            type="button"
            className="os-button"
            onClick={() => void logs.refetch()}
          >
            {t('list.retry')}
          </button>
        </p>
      )}
      <div className="os-group">
        {items.slice(0, limit).map((item) => (
          <div
            className="os-group-row"
            key={`${item.timeMs} ${item.kind} ${item.host} ${item.program ?? ''} ${item.chunkId ?? ''}`}
          >
            <Icon
              name={ICON[item.kind]}
              className={item.kind === 'allowed' ? 'os-ok' : ''}
            />
            <span>{textOf(item)}</span>
            {item.count > 1 && (
              <span className="os-mute">
                {t('activity.times', { count: item.count })}
              </span>
            )}
            <time
              className="os-end os-mute"
              dateTime={new Date(item.timeMs).toISOString()}
              title={new Date(item.timeMs).toLocaleString()}
            >
              {timeText(item.timeMs)}
            </time>
          </div>
        ))}
        {items.length > limit ? (
          <div className="os-group-row">
            <button
              type="button"
              className="os-text-button"
              onClick={() => setLimit(limit + PAGE)}
            >
              {t('activity.older')}
            </button>
          </div>
        ) : (
          createdAtMs > 0 && (
            <div className="os-group-row">
              <Icon name="play" />
              <span>
                {sandbox.createdFromWorkloadTemplate?.name
                  ? t('activity.createdFrom', {
                      template: sandbox.createdFromWorkloadTemplate.name,
                    })
                  : t('activity.created')}
              </span>
              <time
                className="os-end os-mute"
                dateTime={new Date(createdAtMs).toISOString()}
                title={new Date(createdAtMs).toLocaleString()}
              >
                {timeText(createdAtMs)}
              </time>
            </div>
          )
        )}
      </div>
    </>
  );
};

export default ActivityView;
