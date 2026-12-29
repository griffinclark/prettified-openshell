import { useFeatureFlags } from '../api/auth';
import {
  useAllWorkspacesDraftSummary,
  useWorkspacesDraftSummaries,
} from '../api/draftSummary';
import { useUserRole } from '../api/rbac';
import { useWorkspaces } from '../api/workspaces';

// The agents with requests that wait, in every workspace the user can read. A
// platform admin gets them in one request; the gateway answers everyone else
// for each workspace they are in.
const useWaitingAgents = (enabled = true) => {
  const { isPlatformAdmin, isLoading: isRoleLoading } = useUserRole();
  const isOn = useFeatureFlags().draftPolicy && !isRoleLoading && enabled;
  const workspaces = useWorkspaces(undefined, {
    enabled: isOn && !isPlatformAdmin,
  });
  const names = (workspaces.data ?? []).map(({ metadata }) => metadata.name);
  const all = useAllWorkspacesDraftSummary(isOn && isPlatformAdmin);
  const each = useWorkspacesDraftSummaries(names, isOn && !isPlatformAdmin);
  const summary = isPlatformAdmin ? all : each;
  const isWorkspacesError = !isPlatformAdmin && workspaces.isError;

  return {
    agents: summary.items,
    total: summary.totalPending,
    // The list is only complete when every read has answered.
    isLoading:
      isRoleLoading ||
      summary.isLoading ||
      (!isPlatformAdmin && workspaces.isLoading),
    error:
      summary.isError || isWorkspacesError
        ? ((summary.error ?? workspaces.error) as Error | null)
        : null,
    failedWorkspaces: isPlatformAdmin ? [] : each.failedWorkspaces,
  };
};

export default useWaitingAgents;
