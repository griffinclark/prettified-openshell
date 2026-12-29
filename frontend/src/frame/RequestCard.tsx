import { useId, useLayoutEffect, useState } from 'react';

import { useAuthConfig, useFeatureFlags } from '../api/auth';
import { useEffectiveSandboxPolicy } from '../api/policy';
import { useWorkspaceRole } from '../api/rbac';
import EditDraftModal from '../components/SandboxDraftsTab/EditDraftModal';
import { useDraftActions } from '../components/SandboxDraftsTab/useDraftActions';
import { useI18n } from '../i18n';
import type { NetworkPolicyRule, PolicyChunk } from '../types';
import { isAimed, moved } from './aim';
import { approveCommand } from './commands';
import {
  concerns,
  grantsOf,
  programName,
  programsOf,
  reasonOf,
} from './request';
import type { Grant } from './request';
import { useShells } from './shells';

const WEB_PORTS = [80, 443];

// More than this is cut until the user asks: an agent writes the reason, and a
// long one would push what it gets out of sight.
const REASON_MAX = 300;

const Reason: React.FC<{ text: string }> = ({ text }) => {
  const { t } = useI18n('agents');
  const [isWhole, setWhole] = useState(false);
  const isCut = !isWhole && text.length > REASON_MAX;
  return (
    <>
      “{isCut ? `${text.slice(0, REASON_MAX)}…` : text}”{' '}
      {isCut && (
        <button
          type="button"
          className="os-inline"
          onClick={() => setWhole(true)}
        >
          {t('request.showAll')}
        </button>
      )}{' '}
      <span className="os-mute">{t('request.writtenBy')}</span>
    </>
  );
};

const siteOf = ({ host, ports }: Grant): string =>
  ports.every((port) => WEB_PORTS.includes(port))
    ? host
    : `${host}, port ${ports.join(', ')}`;

// The same rule with nothing but reading. The gateway only holds an endpoint
// to a limit when it knows the protocol and is told to enforce it.
const readOnly = (rule: NetworkPolicyRule): NetworkPolicyRule => ({
  ...rule,
  endpoints: rule.endpoints?.map((endpoint) => ({
    ...endpoint,
    protocol: 'rest',
    access: 'NETWORK_ACCESS_PRESET_READ_ONLY',
    enforcement: 'NETWORK_ENFORCEMENT_MODE_ENFORCE',
  })),
});

// Whether readOnly would mean what it says: the whole rule is plain web
// traffic that nothing limits yet.
const canBeReadOnly = (rule: NetworkPolicyRule | undefined): boolean => {
  const grants = grantsOf(rule);
  return (
    grants.length > 0 &&
    grants.every(
      ({ kind, ports }) =>
        (kind === 'any' || kind === 'write') &&
        ports.every((port) => WEB_PORTS.includes(port)),
    ) &&
    (rule?.endpoints ?? []).every(
      ({ protocol, rules }) =>
        !rules?.length && (!protocol || ['tcp', 'rest'].includes(protocol)),
    )
  );
};

// The field gets the focus, and that alone may leave the buttons out of sight.
const reveal = (form: HTMLFormElement | null) =>
  form?.scrollIntoView?.({ block: 'nearest' });

type RequestCardProps = {
  workspace: string;
  name: string;
  // What to call the agent.
  agent: string;
  chunk: PolicyChunk;
  // It took the place of a request the user may have been reading.
  isReplacement?: boolean;
  onDecided: (decision: 'allowed' | 'denied') => void;
};

// A request for access that waits for an answer, with what it takes to give
// one: who asks, why, from where, what it would get and what to look out for.
const RequestCard: React.FC<RequestCardProps> = ({
  workspace,
  name,
  agent,
  chunk,
  isReplacement = false,
  onDecided,
}) => {
  const { t } = useI18n('agents');
  const id = useId();
  const features = useFeatureFlags();
  const place = useAuthConfig().data?.place ?? t('place.gateway');
  const { isWorkspaceAdmin } = useWorkspaceRole(workspace);
  const isGlobalPolicy =
    useEffectiveSandboxPolicy(workspace, name).data?.policySource === 'GLOBAL';
  const { approve, reject, edit, mutationError } = useDraftActions(
    workspace,
    name,
  );
  const { openMac } = useShells();
  const [denial, setDenial] = useState<string>();
  const [isCommandShown, setCommandShown] = useState(false);
  // The request as it was when the user began to edit it.
  const [editing, setEditing] = useState<PolicyChunk | null>(null);

  // What the user is reading. Another version of the request has to be read
  // again; only one they made themselves counts as read.
  const content = JSON.stringify([chunk.proposedRule, chunk.rationale]);
  const [read, setRead] = useState(isReplacement ? undefined : content);
  const [isOwnEdit, setOwnEdit] = useState(false);
  if (isOwnEdit && content !== read) {
    setRead(content);
    setOwnEdit(false);
  }
  const hasChanged = content !== read;
  const [reviewed, setReviewed] = useState<string>();
  const isReviewed = reviewed === content;

  // What stands on the page moves when a card comes, goes or reads otherwise.
  useLayoutEffect(moved, [content, isReviewed]);
  useLayoutEffect(() => moved, []);

  const grants = grantsOf(chunk.proposedRule);
  const programs = programsOf(chunk.proposedRule);
  const reason = reasonOf(chunk);
  const cautions = concerns(chunk);
  const needsReview = cautions.length > 0 || hasChanged;
  const isBusy = approve.isPending || reject.isPending || edit.isPending;
  const command = approveCommand(workspace, name, chunk.id);

  const [first] = grants;
  const isWeb = first?.ports.every((port) => WEB_PORTS.includes(port)) ?? true;
  const host = first?.host || chunk.ruleName || '';

  const allow = () =>
    approve.mutate(
      { chunkId: chunk.id, reviewToken: chunk.reviewToken },
      { onSuccess: () => onDecided('allowed') },
    );
  const deny = () =>
    reject.mutate(
      { chunkId: chunk.id, reason: denial?.trim() || undefined },
      { onSuccess: () => onDecided('denied') },
    );
  const change = (proposedRule: NetworkPolicyRule, onSuccess?: () => void) =>
    edit.mutate(
      { chunkId: chunk.id, proposedRule },
      {
        onSuccess: () => {
          setOwnEdit(true);
          onSuccess?.();
        },
      },
    );

  return (
    <section className="os-request" aria-labelledby={id}>
      <h2 id={id}>
        {isWeb
          ? t('request.title', { agent, host })
          : t('request.titlePort', {
              agent,
              host,
              port: first.ports.join(', '),
            })}
      </h2>
      <dl>
        <dt>{t('request.why')}</dt>
        <dd>
          {reason ? (
            <Reason text={reason} />
          ) : (
            t('request.noReason', {
              count: Math.max(1, chunk.hitCount),
              program: programName(chunk.binary) ?? t('request.someProgram'),
            })
          )}
        </dd>
        <dt>{t('request.where')}</dt>
        <dd>
          {workspace === 'default'
            ? t('request.whereIs', { place, name })
            : t('request.whereIsIn', { place, workspace, name })}
        </dd>
        <dt>{t('request.gets')}</dt>
        <dd>
          {grants.map((grant) => (
            <div key={`${grant.host}:${grant.ports.join()}`}>
              {grant.kind === 'calls'
                ? grant.calls?.map((call) => (
                    <code key={call} className="os-call">
                      {call}
                    </code>
                  ))
                : t(`request.kind.${grant.kind}`, { site: siteOf(grant) })}
              {grant.except && (
                <div>
                  {t('request.except', { calls: grant.except.join(', ') })}
                </div>
              )}
            </div>
          ))}
          <div className="os-mute">
            {programs.length > 0
              ? t('request.forPrograms', { programs: programs.join(', ') })
              : t('request.forAll')}
          </div>
        </dd>
        <dt>{t('request.check')}</dt>
        <dd>
          {cautions.length > 0 ? (
            <>
              <b>{t('request.lookCloser')}</b> {cautions.join(' ')}
            </>
          ) : chunk.validationResult ? (
            t('request.ok')
          ) : (
            t('request.unchecked')
          )}
        </dd>
      </dl>
      {hasChanged && <p className="os-note">{t('request.changed')}</p>}
      {isGlobalPolicy && <p className="os-note">{t('request.globalPolicy')}</p>}
      {mutationError && (
        <p className="os-note os-bad" role="alert">
          {t('request.failed', { message: (mutationError as Error).message })}
        </p>
      )}
      {!isWorkspaceAdmin && <p className="os-note">{t('request.adminOnly')}</p>}
      {isWorkspaceAdmin && denial !== undefined && (
        <form
          className="os-deny"
          ref={reveal}
          onSubmit={(event) => {
            event.preventDefault();
            deny();
          }}
        >
          <label htmlFor={`${id}-why`}>{t('request.denyLabel')}</label>
          <textarea
            id={`${id}-why`}
            rows={2}
            value={denial}
            aria-describedby={`${id}-hint`}
            // The user has just asked for this field.
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            onChange={(event) => setDenial(event.target.value)}
          />
          <p id={`${id}-hint`} className="os-mute">
            {t('request.denyHint')}
          </p>
          <div className="os-buttons">
            <button
              type="submit"
              className="os-button os-primary"
              disabled={isBusy}
            >
              {t('request.deny')}
            </button>
            <button
              type="button"
              className="os-button"
              onClick={() => setDenial(undefined)}
            >
              {t('request.cancel')}
            </button>
          </div>
        </form>
      )}
      {isWorkspaceAdmin && denial === undefined && (
        <div className="os-buttons">
          {!isGlobalPolicy &&
            (needsReview && !isReviewed ? (
              <button
                type="button"
                className="os-button os-primary"
                onClick={() => {
                  setRead(content);
                  setReviewed(content);
                }}
              >
                {t('request.review')}
              </button>
            ) : (
              <button
                type="button"
                className="os-button os-primary"
                disabled={isBusy}
                onClick={(event) => isAimed(event) && allow()}
              >
                {isReviewed ? t('request.allowAnyway') : t('request.allow')}
              </button>
            ))}
          {canBeReadOnly(chunk.proposedRule) && chunk.proposedRule && (
            <button
              type="button"
              className="os-button"
              title={t('request.readOnlyHint')}
              disabled={isBusy}
              onClick={() => change(readOnly(chunk.proposedRule ?? {}))}
            >
              {t('request.readOnly')}
            </button>
          )}
          {isReviewed && (
            <button
              type="button"
              className="os-button"
              onClick={() => setEditing(chunk)}
            >
              {t('request.edit')}
            </button>
          )}
          <button
            type="button"
            className="os-button"
            disabled={isBusy}
            onClick={() => setDenial('')}
          >
            {t('request.denyWhy')}
          </button>
          <button
            type="button"
            className="os-button os-bare"
            aria-expanded={isCommandShown}
            onClick={() => setCommandShown(!isCommandShown)}
          >
            {isCommandShown ? t('request.hideCommand') : t('request.command')}
          </button>
          <span className="os-mute os-until">{t('request.until')}</span>
        </div>
      )}
      {isCommandShown && (
        <div className="os-command">
          <code>{command}</code>
          {features.desktop && (
            <button
              type="button"
              className="os-button"
              onClick={() => openMac(command)}
            >
              {t('request.type')}
            </button>
          )}
        </div>
      )}
      <EditDraftModal
        chunk={editing}
        onClose={() => {
          edit.reset();
          setEditing(null);
        }}
        onSave={(_chunkId, rule) => change(rule, () => setEditing(null))}
        isPending={edit.isPending}
        error={edit.isError ? (edit.error as Error).message : undefined}
      />
    </section>
  );
};

export default RequestCard;
