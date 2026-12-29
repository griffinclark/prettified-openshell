import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { useFeatureFlags } from '../api/auth';
import type { ApiError } from '../api/client';
import { useDraftPolicy, useSandboxPolicy } from '../api/policy';
import { useProviderExpiry } from '../api/providers';
import { useDeleteSandbox, useSandbox } from '../api/sandboxes';
import { useAlerts } from '../app/AlertContext';
import ConfirmDeleteModal from '../components/ConfirmDeleteModal';
import SandboxAttention from '../components/sandbox/SandboxAttention';
import { useI18n } from '../i18n';
import { deletionOutcome, describeDeletion } from '../utils/deletion';
import {
  canResumeSandbox,
  canStartSandbox,
  canStopSandbox,
  canSuspendSandbox,
} from '../utils/sandboxLifecycle';
import { sandboxPath, workspacePath } from '../utils/workspaceNames';
import AccessView from './AccessView';
import ActivityView from './ActivityView';
import AgentRequests from './AgentRequests';
import FilesView from './FilesView';
import { Icon } from './icons';
import { tellNative } from './native';
import { waiting } from './request';
import SetupView from './SetupView';
import { useShells } from './shells';
import useLifecycle from './useLifecycle';
import useMenu from './useMenu';

const VIEWS = ['activity', 'files', 'access', 'setup'] as const;
type View = (typeof VIEWS)[number];

const viewOf = (value: string | null): View =>
  VIEWS.find((view) => view === value) ?? 'activity';

type AgentDetailProps = { workspace: string; name: string };

// One agent: what it asks for and did, its files, what it can reach and how
// it was set up.
const AgentDetail: React.FC<AgentDetailProps> = ({ workspace, name }) => {
  const { t } = useI18n('agents');
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = viewOf(searchParams.get('view'));
  const features = useFeatureFlags();
  const { addAlert } = useAlerts();
  const sandbox = useSandbox(workspace, name);
  const drafts = useDraftPolicy(workspace, name);
  const policy = useSandboxPolicy(workspace, name);
  const providerExpiry = useProviderExpiry(workspace);
  const lifecycle = useLifecycle(workspace);
  const deleteSandbox = useDeleteSandbox(workspace);
  const { openAgent } = useShells();
  const [isDeleting, setDeleting] = useState(false);
  const menu = useMenu();
  const tabs = useRef<HTMLDivElement>(null);
  const isShowingRequests = view === 'activity' && features.draftPolicy;

  // An alert about the request that is on screen would say nothing new.
  useEffect(() => {
    if (!isShowingRequests) {
      return undefined;
    }
    tellNative({ type: 'showing', workspace, sandbox: name });
    return () => tellNative({ type: 'showing' });
  }, [isShowingRequests, workspace, name]);

  const show = (next: View) =>
    setSearchParams(next === 'activity' ? {} : { view: next }, {
      replace: true,
    });
  const moveTab = (event: React.KeyboardEvent, index: number) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const next = by && VIEWS[index + by];
    if (next) {
      event.preventDefault();
      show(next);
      tabs.current
        ?.querySelectorAll<HTMLElement>('[role=tab]')
        [index + by].focus();
    }
  };

  const { data } = sandbox;
  const isGone =
    sandbox.isError && (sandbox.error as ApiError | null)?.status === 404;
  const back = (
    <Link
      to={`${workspacePath(workspace)}/sandboxes`}
      className="os-round os-back"
      aria-label={t('detail.back')}
      title={t('detail.back')}
    >
      <Icon name="chevron" />
    </Link>
  );

  if (isGone || (sandbox.isError && !data)) {
    return (
      <section className="os-detail" aria-label={name}>
        <div className="os-top">{back}</div>
        <div className="os-body">
          <div className="os-empty" role="alert">
            <h2>
              {t(isGone ? 'detail.gone' : 'detail.failedToLoad', { name })}
            </h2>
            {!isGone && <p>{(sandbox.error as Error).message}</p>}
            <button
              type="button"
              className="os-button"
              onClick={() => void sandbox.refetch()}
            >
              {t('list.retry')}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const phase = data?.status.phase;
  const isRunning = phase === 'READY';
  const isWaiting = waiting(drafts.data?.chunks ?? []).length > 0;

  return (
    <section className="os-detail" aria-label={name}>
      <div className="os-top">
        <div className="os-top-side">
          {back}
          <h1>{name}</h1>
        </div>
        <div
          className="os-segments"
          role="tablist"
          aria-label={t('detail.views', { name })}
          ref={tabs}
        >
          {VIEWS.map((one, index) => (
            <button
              key={one}
              type="button"
              role="tab"
              aria-selected={one === view}
              tabIndex={one === view ? 0 : -1}
              onClick={() => show(one)}
              onKeyDown={(event) => moveTab(event, index)}
            >
              {t(`detail.${one}`)}
              {one === 'activity' && view !== one && isWaiting && (
                <i className="os-dot" title={t('list.waitingForYou')} />
              )}
            </button>
          ))}
        </div>
        <div className="os-top-side os-top-actions">
          {features.terminal && isRunning && (
            <button
              type="button"
              className="os-round"
              aria-label={t('list.openShell')}
              title={t('list.openShell')}
              onClick={() => openAgent(workspace, name)}
            >
              <Icon name="terminal" />
            </button>
          )}
          {phase && (
            <div className="os-menu-anchor" ref={menu.anchor}>
              <button
                type="button"
                className="os-round"
                aria-label={t('detail.more')}
                title={t('detail.more')}
                {...menu.button}
              >
                <Icon name="more" />
              </button>
              {menu.isOpen && (
                <div
                  className="os-menu os-from-right"
                  aria-label={t('detail.more')}
                  {...menu.list}
                >
                  {phase === 'COMPLETED' && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => lifecycle.runAgain(name)}
                    >
                      {t('detail.runAgain')}
                    </button>
                  )}
                  {canStartSandbox(phase) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => lifecycle.start(name)}
                    >
                      {t('detail.start')}
                    </button>
                  )}
                  {canResumeSandbox(phase) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => lifecycle.resume(name)}
                    >
                      {t('detail.resume')}
                    </button>
                  )}
                  {canStopSandbox(phase) && phase !== 'COMPLETED' && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => lifecycle.stop(name)}
                    >
                      {t('detail.stop')}
                    </button>
                  )}
                  {canSuspendSandbox(phase) && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => lifecycle.suspend(name)}
                    >
                      {t('detail.suspend')}
                    </button>
                  )}
                  <Link
                    role="menuitem"
                    to={`${sandboxPath(workspace, name)}/details`}
                  >
                    {t('detail.allDetails')}
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    className="os-bad"
                    onClick={() => setDeleting(true)}
                  >
                    {t('detail.delete')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="os-body" role="tabpanel" aria-label={t(`detail.${view}`)}>
        {data && (
          <SandboxAttention
            sandbox={data}
            policyView={policy.data}
            providerExpiry={providerExpiry}
            mode="detail"
            wrapper={(alerts) => <div className="os-alerts">{alerts}</div>}
          />
        )}
        {isShowingRequests && (
          <AgentRequests workspace={workspace} name={name} />
        )}
        {data && view === 'activity' && (
          <ActivityView workspace={workspace} sandbox={data} />
        )}
        {data &&
          view === 'files' &&
          (isRunning && features.fileTransfer ? (
            <>
              <FilesView workspace={workspace} name={name} />
              <p className="os-pad">
                <Link to={`${sandboxPath(workspace, name)}/details?tab=files`}>
                  {t('files.addFiles')}
                </Link>
              </p>
            </>
          ) : (
            <p className="os-mute os-pad">
              {features.fileTransfer
                ? t('files.notRunning', { name })
                : t('files.switchedOff')}
            </p>
          ))}
        {data && view === 'access' && (
          <AccessView workspace={workspace} sandbox={data} />
        )}
        {data && view === 'setup' && (
          <SetupView workspace={workspace} sandbox={data} />
        )}
      </div>
      <ConfirmDeleteModal
        title={t('detail.deleteTitle', { name })}
        body={t('detail.deleteBody')}
        confirmName={name}
        isOpen={isDeleting}
        isDeleting={deleteSandbox.isPending}
        error={
          deleteSandbox.isError
            ? (deleteSandbox.error as Error).message
            : undefined
        }
        onConfirm={() =>
          deleteSandbox.mutate(name, {
            onSuccess: (result) => {
              const notice = describeDeletion(
                { singular: 'sandbox', plural: 'sandboxes' },
                name,
                deletionOutcome(result),
              );
              addAlert(notice.title, notice.variant);
              navigate(`${workspacePath(workspace)}/sandboxes`, {
                state: { gone: name },
              });
            },
          })
        }
        onCancel={() => {
          deleteSandbox.reset();
          setDeleting(false);
        }}
      />
    </section>
  );
};

export default AgentDetail;
