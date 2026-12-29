import {
  Content,
  Flex,
  FlexItem,
  Label,
  PageSection,
  Title,
} from '@patternfly/react-core';
import { Navigate, useSearchParams } from 'react-router-dom';

import { useWorkspace } from '../api/workspaces';
import PhaseLabel from '../components/PhaseLabel';
import ProfilesTab from '../components/provider/ProfilesTab';
import RefreshErrorAlert, {
  isRefreshError,
} from '../components/RefreshErrorAlert';
import TemplatesTab from '../components/TemplatesTab';
import WorkspaceGate from '../components/WorkspaceGate';
import { useSlots } from '../slots';
import MemberListPage from './MemberListPage';
import ProviderListPage from './ProviderListPage';
import SandboxListPage from './SandboxListPage';
import type { CredentialInputSlot } from '../types';

// The things of a workspace, each a page of its own under the workspace
// that the navigation is in.
export type WorkspaceSection =
  'sandboxes' | 'providers' | 'profiles' | 'templates' | 'members';

const SECTIONS: Record<WorkspaceSection, { title: string; intro: string }> = {
  sandboxes: {
    title: 'Agents',
    intro:
      "Each runs in a sandbox of its own and reaches only what it's allowed to.",
  },
  providers: {
    title: 'Connections',
    intro:
      'The sign-ins agents use to reach models and services. The command line calls them providers.',
  },
  profiles: {
    title: 'Connection types',
    intro:
      "What a connection is made from: the keys its sign-in holds, the sites it may reach and the programs allowed to use it. This workspace's own, and the shared ones. The command line calls them provider profiles.",
  },
  templates: {
    title: 'Templates',
    intro:
      'Reusable setups for agents: an image, a command, an environment and resources.',
  },
  members: {
    title: 'People',
    intro: 'Who can use this workspace, and in which role.',
  },
};

type WorkspaceDetailPageProps = {
  workspace: string;
  // Which of the workspace's things the page shows.
  section?: WorkspaceSection;
  onSelectSandbox?: (name: string) => void;
  onViewSandbox?: (name: string, tab?: string) => void;
  onSelectProvider?: (name: string) => void;
  renderCredentialInput?: CredentialInputSlot;
};

const WorkspaceDetailPage: React.FC<WorkspaceDetailPageProps> = ({
  workspace,
  section = 'sandboxes',
  onSelectSandbox,
  onViewSandbox,
  onSelectProvider,
  renderCredentialInput,
}) => {
  const slots = useSlots();
  const resolvedCredentialInput =
    renderCredentialInput ?? slots.credentialInput;
  const workspaceQuery = useWorkspace(workspace);
  // Profiles were once a tab of Providers (?tab=profiles); a link to that
  // still opens them.
  const [searchParams] = useSearchParams();
  const legacyProfilesTab =
    section === 'providers' && searchParams.get('tab') === 'profiles';

  if (legacyProfilesTab) {
    return (
      <Navigate
        to={`/workspaces/${encodeURIComponent(workspace)}/profiles`}
        replace
      />
    );
  }

  // A refresh of the workspace that did not get through is reported above
  // the details; a first load that failed is WorkspaceGate's to say.
  const refreshFailed = isRefreshError(workspaceQuery);
  const { title, intro } = SECTIONS[section];
  const details = workspaceQuery.data;

  return (
    <WorkspaceGate workspace={workspace}>
      <PageSection>
        {refreshFailed && (
          <RefreshErrorAlert
            title={`Couldn't refresh workspace ${workspace}`}
            error={workspaceQuery.error}
            onRetry={() => workspaceQuery.refetch()}
            className="pf-v6-u-mb-md"
            data-testid="workspace-refresh-error"
          />
        )}
        <Flex
          alignItems={{ default: 'alignItemsCenter' }}
          gap={{ default: 'gapMd' }}
        >
          <FlexItem>
            <Title headingLevel="h1" data-testid="workspace-section-title">
              {title}
            </Title>
          </FlexItem>
          <FlexItem>
            <Label isCompact variant="outline" data-testid="workspace-name">
              {workspace}
            </Label>
          </FlexItem>
          {details && details.phase !== 'ACTIVE' && (
            <FlexItem>
              <PhaseLabel phase={details.phase} />
            </FlexItem>
          )}
        </Flex>
        <Content component="p">{intro}</Content>
      </PageSection>
      <PageSection>
        {section === 'sandboxes' && (
          <SandboxListPage
            workspace={workspace}
            onSelect={onSelectSandbox}
            onViewSandbox={onViewSandbox}
          />
        )}
        {section === 'providers' && (
          <ProviderListPage
            workspace={workspace}
            onSelect={onSelectProvider}
            renderCredentialInput={resolvedCredentialInput}
          />
        )}
        {section === 'profiles' && <ProfilesTab workspace={workspace} />}
        {section === 'templates' && <TemplatesTab workspace={workspace} />}
        {section === 'members' && <MemberListPage workspace={workspace} />}
      </PageSection>
    </WorkspaceGate>
  );
};

export default WorkspaceDetailPage;
