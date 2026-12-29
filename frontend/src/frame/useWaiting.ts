import { useWorkspaceDraftSummary } from '../api/draftSummary';
import type { LiveRequest } from '../types';
import { useLive } from './live';

export type Waiting = {
  count: number;
  // The first request an agent wrote itself, or else the first, where the server says what the requests are.
  first?: LiveRequest;
};

// The requests that wait for the user, by the name of the agent in this
// workspace.
const useWaiting = (workspace: string | undefined): Map<string, Waiting> => {
  const live = useLive();
  const { bySandbox } = useWorkspaceDraftSummary(
    workspace ?? '',
    !live && !!workspace,
  );
  const waiting = new Map<string, Waiting>();
  if (live) {
    for (const request of live.requests) {
      if (request.workspace === workspace) {
        const known = waiting.get(request.sandbox);
        waiting.set(request.sandbox, {
          count: (known?.count ?? 0) + 1,
          first:
            known?.first && (known.first.reason || !request.reason)
              ? known.first
              : request,
        });
      }
    }
  } else {
    for (const [name, { pendingCount }] of Object.entries(bySandbox)) {
      if (pendingCount > 0) {
        waiting.set(name, { count: pendingCount });
      }
    }
  }
  return waiting;
};

export default useWaiting;
