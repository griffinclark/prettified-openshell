import { AlertVariant } from '@patternfly/react-core';

import {
  useResumeSandbox,
  useStartSandbox,
  useStopSandbox,
  useSuspendSandbox,
} from '../api/sandboxes';
import { useAlerts } from '../app/AlertContext';
import { useI18n } from '../i18n';
import { stopFoundNoSandbox } from '../utils/sandboxLifecycle';

// Starting and stopping the agents of a workspace, saying so when it fails.
const useLifecycle = (workspace: string) => {
  const { t } = useI18n('agents');
  const { t: tSandboxes } = useI18n('sandboxes');
  const { addAlert, addDanger } = useAlerts();
  const stopSandbox = useStopSandbox(workspace);
  const startSandbox = useStartSandbox(workspace);
  const suspendSandbox = useSuspendSandbox(workspace);
  const resumeSandbox = useResumeSandbox(workspace);

  const failed = (name: string) => ({
    onError: (error: Error) =>
      stopFoundNoSandbox(error)
        ? addAlert(
            tSandboxes('lifecycle.stopRemoved', { name }),
            AlertVariant.warning,
          )
        : addDanger(t('detail.actionFailed', { name, message: error.message })),
  });
  const start = (name: string) => startSandbox.mutate(name, failed(name));
  return {
    // What a finished agent takes: the gateway may refuse a start that no stop
    // went before (utils/sandboxLifecycle).
    runAgain: (name: string) =>
      stopSandbox.mutate(name, {
        ...failed(name),
        onSuccess: () => start(name),
      }),
    stop: (name: string) => stopSandbox.mutate(name, failed(name)),
    start,
    suspend: (name: string) => suspendSandbox.mutate(name, failed(name)),
    resume: (name: string) => resumeSandbox.mutate(name, failed(name)),
  };
};

export default useLifecycle;
