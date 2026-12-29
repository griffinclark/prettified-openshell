import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

type MockRole = {
  isPlatformAdmin: boolean;
  isUser: boolean;
  isUnentitled: boolean;
  isLoading: boolean;
};

const entitledUser = (): MockRole => ({
  isPlatformAdmin: false,
  isUser: true,
  isUnentitled: false,
  isLoading: false,
});

let mockRole: MockRole = entitledUser();
jest.mock('../../api/rbac', () => ({
  useUserRole: () => mockRole,
}));

// The workspaces the signed-in user can see, which is where home leads.
let mockWorkspaces: { metadata: { name: string } }[] = [];
// The read of one workspace that a page of it waits for: by default it is
// there.
type MockWorkspaceRead = {
  data?: unknown;
  isLoading: boolean;
  isError: boolean;
  error?: Error & { status?: number };
};
let mockWorkspaceRead: MockWorkspaceRead = {
  data: { metadata: { name: 'team-a' } },
  isLoading: false,
  isError: false,
};
jest.mock('../../api/workspaces', () => ({
  useWorkspaces: () => ({ data: mockWorkspaces, isLoading: false }),
  useWorkspace: () => ({ ...mockWorkspaceRead, refetch: jest.fn() }),
}));

// The shell and the pages are not what is under test: only which page a path
// leads to, and for whom.
jest.mock('../AppLayout', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
const mockPage = (testId: string) => ({
  __esModule: true,
  default: () => <div data-testid={testId} />,
});
// The workspace page says which workspace and which of its sections it was
// given, and where the router is.
jest.mock('../../pages/WorkspaceDetailPage', () => {
  const MockWorkspacePage = ({
    workspace,
    section,
  }: {
    workspace: string;
    section: string;
  }) => {
    const { useLocation } =
      jest.requireActual<typeof import('react-router-dom')>('react-router-dom');
    const location = useLocation();
    return (
      <div data-testid="workspace">
        {workspace}/{section} at {location.pathname}
        {location.search}
      </div>
    );
  };
  return { __esModule: true, default: MockWorkspacePage };
});
jest.mock('../../pages/EntitlementPage', () => mockPage('entitlement-screen'));
jest.mock('../../pages/GatewayOverviewPage', () => mockPage('gateway'));
jest.mock('../../pages/AllSandboxesPage', () => mockPage('all-sandboxes'));
jest.mock('../../pages/AllWorkspacesPage', () => mockPage('all-workspaces'));
jest.mock('../../frame/RequestsPage', () => mockPage('requests'));
// The agents page says which agent it was given.
jest.mock('../../frame/AgentsPage', () => {
  const MockAgentsPage = () => {
    const { useParams } =
      jest.requireActual<typeof import('react-router-dom')>('react-router-dom');
    const { workspace, sandbox } = useParams();
    return (
      <div data-testid="agents">
        {workspace}/{sandbox ?? 'none'}
      </div>
    );
  };
  return { __esModule: true, default: MockAgentsPage };
});
jest.mock('../../pages/WorkspaceListPage', () => mockPage('workspace-list'));
jest.mock('../../pages/SandboxDetailPage', () => mockPage('sandbox'));
jest.mock('../../pages/ProviderDetailPage', () => mockPage('provider'));
jest.mock('../../pages/GlobalPolicyPage', () => mockPage('global-policy'));
jest.mock('../../pages/SettingsPage', () => mockPage('settings'));
jest.mock('../../pages/CreateSandboxPage', () => mockPage('create-sandbox'));

import AuthenticatedRoutes from '../AuthenticatedRoutes';

const renderAt = (route: string) =>
  render(
    <MemoryRouter
      initialEntries={[route]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AuthenticatedRoutes />
    </MemoryRouter>,
  );

describe('AuthenticatedRoutes', () => {
  beforeEach(() => {
    mockRole = entitledUser();
    mockWorkspaces = [];
    mockWorkspaceRead = {
      data: { metadata: { name: 'team-a' } },
      isLoading: false,
      isError: false,
    };
    window.localStorage.clear();
  });

  // A link straight to the wizard reads the workspace first, as the
  // workspace's section pages do, so someone who is not a member is told so
  // instead of being given a form the gateway will refuse.
  it('opens the create-sandbox wizard for a member of the workspace', () => {
    renderAt('/workspaces/team-a/create-sandbox');
    expect(screen.getByTestId('create-sandbox')).toBeInTheDocument();
  });

  it('tells someone who is not a member, instead of opening the wizard', () => {
    const refusal = Object.assign(
      new Error('permission denied: not a member of workspace team-a'),
      { status: 403 },
    );
    mockWorkspaceRead = { isLoading: false, isError: true, error: refusal };
    renderAt('/workspaces/team-a/create-sandbox');

    expect(screen.queryByTestId('create-sandbox')).not.toBeInTheDocument();
    expect(screen.getByTestId('workspace-not-member')).toHaveTextContent(
      "You're not a member of team-a",
    );
    expect(screen.getByTestId('workspace-not-member')).toHaveTextContent(
      'not a member of workspace team-a',
    );
  });

  it('waits for the workspace before opening the wizard', () => {
    mockWorkspaceRead = { isLoading: true, isError: false };
    renderAt('/workspaces/team-a/create-sandbox');

    expect(screen.queryByTestId('create-sandbox')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Loading workspace')).toBeInTheDocument();
  });

  // A platform page is for platform admins. The route does not decide that
  // for the gateway: it just does not send anyone else to a page that could
  // only show them a refusal. Said, not redirected: a shared link or a typed
  // URL would otherwise land on Workspaces with no word of why.
  it('tells anyone else the page needs a platform admin', () => {
    renderAt('/settings');

    expect(screen.queryByTestId('settings')).not.toBeInTheDocument();
    expect(screen.getByTestId('admin-only-page')).toHaveTextContent(
      'This page needs a platform admin',
    );
    expect(screen.getByTestId('admin-only-workspaces-link')).toHaveAttribute(
      'href',
      '/workspaces',
    );
  });

  // The lists across every workspace are not in the navigation. The Gateway
  // page still links to them.
  it.each([
    ['/sandboxes', 'all-sandboxes'],
    ['/all-workspaces', 'all-workspaces'],
    ['/proposals', 'requests'],
  ])('still serves %s', (route, page) => {
    mockRole = { ...entitledUser(), isPlatformAdmin: true };
    renderAt(route);
    expect(screen.getByTestId(page)).toBeInTheDocument();
  });

  it('decides nothing while the role is still loading', () => {
    mockRole = { ...entitledUser(), isLoading: true };
    renderAt('/settings');

    expect(screen.queryByTestId('settings')).not.toBeInTheDocument();
    expect(screen.queryByTestId('workspace-list')).not.toBeInTheDocument();
    expect(screen.queryByTestId('admin-only-page')).not.toBeInTheDocument();
  });

  // Breadcrumb puts the divider on each child after the first, and it counts
  // its children without looking inside a fragment. The workspace is in the
  // navigation's switcher, so the trail starts at the agent.
  it('leads the details of an agent back to it', () => {
    const { container } = renderAt('/workspaces/team-a/sandboxes/sb/details');

    const crumbs = screen.getAllByRole('listitem');
    expect(crumbs.map((crumb) => crumb.textContent)).toEqual([
      'sb',
      'All details',
    ]);
    expect(screen.getByRole('link', { name: 'sb' })).toHaveAttribute(
      'href',
      '/workspaces/team-a/sandboxes/sb',
    );
    expect(
      container.querySelectorAll('.pf-v6-c-breadcrumb__item-divider'),
    ).toHaveLength(1);
  });

  // Each thing of a workspace is a page of its own under it.
  it.each([['providers'], ['templates'], ['members']])(
    'shows the %s of a workspace on their own route',
    (section) => {
      renderAt(`/workspaces/team-a/${section}`);
      expect(screen.getByTestId('workspace')).toHaveTextContent(
        `team-a/${section} at /workspaces/team-a/${section}`,
      );
    },
  );

  it('shows the agents of a workspace, and one of them', () => {
    const { unmount } = renderAt('/workspaces/team-a/sandboxes');
    expect(screen.getByTestId('agents')).toHaveTextContent('team-a/none');
    unmount();
    renderAt('/workspaces/team-a/sandboxes/sb?view=files');
    expect(screen.getByTestId('agents')).toHaveTextContent('team-a/sb');
  });

  it('shows the agents as a table when asked to', () => {
    renderAt('/workspaces/team-a/sandboxes?view=table');
    expect(screen.getByTestId('workspace')).toHaveTextContent(
      'team-a/sandboxes',
    );
  });

  // The tabs of the page an agent used to have. Its requests are on its own
  // page now, and the rest is under its details.
  it('still leads the links to the tabs of an agent somewhere', () => {
    const { unmount } = renderAt('/workspaces/team-a/sandboxes/sb?tab=logs');
    expect(screen.getByTestId('sandbox')).toBeInTheDocument();
    unmount();
    renderAt('/workspaces/team-a/sandboxes/sb?tab=proposals');
    expect(screen.getByTestId('agents')).toHaveTextContent('team-a/sb');
  });

  it('tells someone who is not a member, instead of showing agents', () => {
    mockWorkspaceRead = {
      isLoading: false,
      isError: true,
      error: Object.assign(new Error('permission denied'), { status: 403 }),
    };
    renderAt('/workspaces/team-a/sandboxes');
    expect(screen.queryByTestId('agents')).not.toBeInTheDocument();
    expect(screen.getByTestId('workspace-not-member')).toBeInTheDocument();
  });

  // The bare workspace URL, and the ?tab= links of the one page it used to
  // be, still lead somewhere.
  it.each([
    [
      '/workspaces/team-a?tab=providers',
      'team-a/providers at /workspaces/team-a/providers',
    ],
    [
      '/workspaces/team-a?tab=profiles',
      'team-a/profiles at /workspaces/team-a/profiles',
    ],
    [
      '/workspaces/team-a?tab=members',
      'team-a/members at /workspaces/team-a/members',
    ],
  ])('sends %s to the section it means', (route, shown) => {
    renderAt(route);
    expect(screen.getByTestId('workspace')).toHaveTextContent(shown);
  });

  // Proposals and services moved to each agent's page.
  it.each([
    ['/workspaces/team-a'],
    ['/workspaces/team-a/proposals'],
    ['/workspaces/team-a/services'],
  ])('sends %s to the agents', (route) => {
    renderAt(route);
    expect(screen.getByTestId('agents')).toHaveTextContent('team-a/none');
  });

  // Home is where the work is: the agents of the workspace last worked
  // in, or of the first there is.
  it('lands on the agents of the first workspace', () => {
    mockWorkspaces = [
      { metadata: { name: 'team-a' } },
      { metadata: { name: 'team-b' } },
    ];
    renderAt('/');
    expect(screen.getByTestId('agents')).toHaveTextContent('team-a/none');
  });

  it('lands in the workspace last worked in, when it still exists', () => {
    mockWorkspaces = [
      { metadata: { name: 'team-a' } },
      { metadata: { name: 'team-b' } },
    ];
    window.localStorage.setItem('openshell.console.workspace', 'team-b');
    const first = renderAt('/');
    expect(screen.getByTestId('agents')).toHaveTextContent('team-b/none');
    first.unmount();

    window.localStorage.setItem('openshell.console.workspace', 'gone');
    renderAt('/no-such-page');
    expect(screen.getByTestId('agents')).toHaveTextContent('team-a/none');
  });

  it('lands on the list that says so when there is no workspace', () => {
    renderAt('/');
    expect(screen.getByTestId('workspace-list')).toBeInTheDocument();
  });

  // It sits beside /workspaces, not under it: a workspace named
  // "all-workspaces" would otherwise be shadowed, and the reverse.
  it('keeps the workspace routes where they were', () => {
    mockRole = { ...entitledUser(), isPlatformAdmin: true };

    const { unmount } = renderAt('/workspaces');
    expect(screen.getByTestId('workspace-list')).toBeInTheDocument();
    unmount();

    const { unmount: unmountAllWorkspaces } = renderAt(
      '/workspaces/all-workspaces',
    );
    expect(screen.getByTestId('agents')).toBeInTheDocument();
    expect(screen.queryByTestId('all-workspaces')).not.toBeInTheDocument();
    unmountAllWorkspaces();

    // Beside /workspaces, not under it: a workspace named "sandboxes" is
    // still that workspace, and the path of an agent is still that agent.
    const { unmount: unmountWorkspace } = renderAt('/workspaces/sandboxes');
    expect(screen.getByTestId('agents')).toBeInTheDocument();
    expect(screen.queryByTestId('sandboxes')).not.toBeInTheDocument();
    unmountWorkspace();

    renderAt('/workspaces/team-a/sandboxes/agent');
    expect(screen.getByTestId('agents')).toHaveTextContent('team-a/agent');
    expect(screen.queryByTestId('sandboxes')).not.toBeInTheDocument();
  });

  it('shows the entitlement screen instead of routes when unentitled', () => {
    mockRole = {
      isPlatformAdmin: false,
      isUser: false,
      isUnentitled: true,
      isLoading: false,
    };
    renderAt('/workspaces');

    expect(screen.getByTestId('entitlement-screen')).toBeInTheDocument();
    expect(screen.queryByTestId('workspace-list')).not.toBeInTheDocument();
  });

  it('does not treat a missing whoami as unentitled', () => {
    mockRole = {
      isPlatformAdmin: false,
      isUser: false,
      isUnentitled: false,
      isLoading: false,
    };
    renderAt('/workspaces');

    expect(screen.queryByTestId('entitlement-screen')).not.toBeInTheDocument();
    expect(screen.getByTestId('workspace-list')).toBeInTheDocument();
  });
});
