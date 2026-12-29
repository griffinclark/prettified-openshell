import { useEffect, useRef, useState } from 'react';

import { useDraftPolicy, useUndoDraftChunk } from '../api/policy';
import { useSandbox } from '../api/sandboxes';
import { useI18n } from '../i18n';
import type { PolicyChunk } from '../types';
import { agentName } from './agent';
import { Icon } from './icons';
import { grantsOf, waiting } from './request';
import RequestCard from './RequestCard';

type Decision = {
  id: string;
  host: string;
  kind: 'allowed' | 'denied';
  // The list of requests knows of it.
  isKnown?: boolean;
};

type AgentRequestsProps = {
  workspace: string;
  name: string;
};

// The requests that took the place of one of these. The gateway changes none:
// it turns the old one down and names the new one, which can be replaced too.
const replacementsOf = (ids: string[], chunks: PolicyChunk[]): Set<string> => {
  const next = new Map(
    chunks.map(({ id, status, rejectionReason }) => [
      id,
      status === 'rejected'
        ? /^superseded by chunk (\S+)$/.exec(rejectionReason ?? '')?.[1]
        : undefined,
    ]),
  );
  const found = new Set<string>();
  for (const id of ids) {
    let by = next.get(id);
    while (by && !found.has(by)) {
      found.add(by);
      by = next.get(by);
    }
  }
  return found;
};

// An answer given just now. It takes the focus that went with the card.
const DecisionRow: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (document.activeElement === document.body) {
      row.current?.focus({ preventScroll: true });
    }
  }, []);
  return (
    <div ref={row} className="os-group os-decided" role="status" tabIndex={-1}>
      <div className="os-group-row">{children}</div>
    </div>
  );
};

// The requests of one agent that wait, and the answers given just now, which
// can still be taken back here.
const AgentRequests: React.FC<AgentRequestsProps> = ({ workspace, name }) => {
  const { t } = useI18n('agents');
  const sandbox = useSandbox(workspace, name).data;
  const agent = (sandbox && agentName(sandbox)) ?? name;
  const drafts = useDraftPolicy(workspace, name);
  const undo = useUndoDraftChunk(workspace, name);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  // The requests in the order they came onto the page. A new one goes below,
  // unless it takes the place of another: nothing moves under the user's hands
  // because an agent asked for more.
  const [order, setOrder] = useState<string[]>([]);

  const chunks = drafts.data?.chunks ?? [];
  const pending = waiting(chunks);
  const added = pending.filter(({ id }) => !order.includes(id));
  if (added.length > 0) {
    const next = [...order];
    for (const { id } of added) {
      const replaced = next.findIndex((old) =>
        replacementsOf([old], chunks).has(id),
      );
      next.splice(replaced < 0 ? next.length : replaced + 1, 0, id);
    }
    setOrder(next);
  }
  const replacements = replacementsOf(order, chunks);

  // An answer that the list knows of and that waits again was taken back
  // somewhere else.
  const isPending = ({ id }: Decision) => pending.some((one) => one.id === id);
  const isNews = (one: Decision) =>
    one.isKnown ? isPending(one) : drafts.data && !isPending(one);
  if (decisions.some(isNews)) {
    setDecisions(
      decisions.flatMap((one) => {
        if (!isNews(one)) {
          return one;
        }
        return one.isKnown ? [] : { ...one, isKnown: true };
      }),
    );
  }

  if (drafts.isError && !drafts.data) {
    return (
      <p className="os-note os-bad" role="alert">
        {t('request.failedToLoad', {
          message: (drafts.error as Error).message,
        })}
      </p>
    );
  }

  const decided = new Set(decisions.map(({ id }) => id));
  return (
    <>
      {decisions.map(({ id, host, kind }) => (
        <DecisionRow key={id}>
          <Icon
            name={kind === 'allowed' ? 'check' : 'blocked'}
            className={kind === 'allowed' ? 'os-ok' : ''}
          />
          <span>
            <b>{t(`request.${kind}`, { host })}</b>{' '}
            {kind === 'allowed' && (
              <span className="os-mute">
                {t(
                  sandbox?.status.phase === 'READY'
                    ? 'request.allowedHint'
                    : 'request.allowedHintIdle',
                )}
              </span>
            )}
            {undo.isError && undo.variables === id && (
              <span className="os-bad">
                {t('request.failed', {
                  message: (undo.error as Error).message,
                })}
              </span>
            )}
          </span>
          {kind === 'allowed' && (
            <button
              type="button"
              className="os-button"
              disabled={undo.isPending}
              onClick={() =>
                undo.mutate(id, {
                  onSuccess: () =>
                    setDecisions((all) => all.filter((one) => one.id !== id)),
                })
              }
            >
              {t('request.undo')}
            </button>
          )}
        </DecisionRow>
      ))}
      {order
        // An answer that went through is not asked for again while the list
        // is read anew.
        .filter((id) => !decided.has(id))
        .flatMap((id) => pending.find((chunk) => chunk.id === id) ?? [])
        .map((chunk) => (
          <RequestCard
            key={chunk.id}
            workspace={workspace}
            name={name}
            agent={agent}
            chunk={chunk}
            isReplacement={replacements.has(chunk.id)}
            onDecided={(kind) =>
              setDecisions((all) => [
                {
                  id: chunk.id,
                  kind,
                  host:
                    grantsOf(chunk.proposedRule)[0]?.host ||
                    chunk.ruleName ||
                    '',
                },
                ...all,
              ])
            }
          />
        ))}
    </>
  );
};

export default AgentRequests;
