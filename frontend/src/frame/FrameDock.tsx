import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';

import { sandboxListQuery } from '../api/sandboxes';
import { sandboxPath } from '../utils/workspaceNames';
import { agentName } from './agent';
import Dock from './Dock';
import useWaiting from './useWaiting';

const AGENT_PATH = /^\/workspaces\/[^/]+\/sandboxes\/[^/]+/;

// The shells under every page, with the agents of the workspace the
// navigation is in to open more of them beside.
const FrameDock: React.FC<{ workspace?: string }> = ({ workspace }) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const sandboxes = useQuery({
    ...sandboxListQuery(workspace ?? ''),
    enabled: !!workspace,
  });
  const waiting = useWaiting(workspace);
  const agents = (sandboxes.data ?? []).map((sandbox) => ({
    workspace: workspace ?? '',
    name: sandbox.metadata.name,
    agent: agentName(sandbox),
    canOpen: sandbox.status.phase === 'READY',
    isWaiting: waiting.has(sandbox.metadata.name),
  }));
  const [shownPath] = AGENT_PATH.exec(pathname) ?? [];

  return (
    <Dock
      agents={agents}
      // One of the agents there are, and not whatever the address says:
      // commands for the user's own shell are made from it.
      selected={agents.find(
        (one) => sandboxPath(one.workspace, one.name) === shownPath,
      )}
      onShow={(...agent) => navigate(sandboxPath(...agent))}
    />
  );
};

export default FrameDock;
