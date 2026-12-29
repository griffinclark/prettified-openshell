import React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import type { CurrentUser, LiveSnapshot } from '../../types';

let mockIsPlatformAdmin = false;
let mockIsUser = true;
let mockIsUnentitled = false;
let mockUser: CurrentUser | undefined;
let mockIsAuthDisabled = false;
const mockSummary = {
  items: [],
  totalPending: 0,
  isLoading: false,
  isError: false,
  error: null,
};

jest.mock('../../api/gateway', () => ({
  useGatewayInfo: () => ({ isLoading: false, isError: false, data: undefined }),
  useGatewayCompatibility: () => ({
    isLoading: false,
    isError: false,
    data: undefined,
  }),
}));
jest.mock('../../api/auth', () => ({
  useCurrentUser: () => ({ data: mockUser }),
  useAuthConfig: () => ({
    data: { place: 'This Mac', authDisabled: mockIsAuthDisabled },
  }),
  useFeatureFlags: () => ({
    globalPolicy: true,
    settings: true,
    draftPolicy: true,
    services: true,
  }),
}));
jest.mock('../../api/rbac', () => ({
  useUserRole: () => ({
    isPlatformAdmin: mockIsPlatformAdmin,
    isUser: mockIsUser,
    isUnentitled: mockIsUnentitled,
  }),
}));
jest.mock('../../api/workspaces', () => ({
  useWorkspaces: jest.fn(() => ({ data: [] })),
}));
jest.mock('../../api/draftSummary', () => ({
  useAllWorkspacesDraftSummary: () => mockSummary,
  useWorkspacesDraftSummaries: () => ({ ...mockSummary, failedWorkspaces: [] }),
}));
let mockLive: LiveSnapshot | undefined;
jest.mock('../../frame/live', () => ({
  LiveProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  useLive: () => mockLive,
}));
// The shells have their own tests.
jest.mock('../../frame/FrameDock', () => ({
  __esModule: true,
  default: () => null,
}));

import { NAV_COUNT_POLL_MS } from '../../constants';
import { useWorkspaces } from '../../api/workspaces';
import AppLayout from '../AppLayout';

const mockUseWorkspaces = useWorkspaces as jest.Mock;

const renderShell = (route: string) =>
  render(
    <MemoryRouter
      initialEntries={[route]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AppLayout>
        <h1>Page</h1>
      </AppLayout>
    </MemoryRouter>,
  );

const primaryNav = () =>
  within(screen.getByRole('navigation', { name: 'Primary navigation' }));

const navLinks = () =>
  primaryNav()
    .getAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')]);

const currentNavItem = () =>
  primaryNav().getByRole('link', { current: 'page' });

const openMenu = () => fireEvent.click(screen.getByTestId('frame-menu'));
const pickFromMenu = (testId: string) => {
  openMenu();
  fireEvent.click(screen.getByTestId(testId));
};

const workspaces = (...names: string[]) =>
  mockUseWorkspaces.mockReturnValue({
    data: names.map((name) => ({ metadata: { name } })),
  });

beforeEach(() => {
  mockIsPlatformAdmin = false;
  mockIsUser = true;
  mockIsUnentitled = false;
  mockIsAuthDisabled = false;
  mockLive = undefined;
  mockSummary.totalPending = 0;
  mockUser = { subject: 'user-1', roles: [] };
  window.localStorage.clear();
  mockUseWorkspaces.mockReset();
  workspaces('team-a', 'team-b');
});

describe('AppLayout navigation', () => {
  it('leads a member to the agents, their access and their workspace', () => {
    renderShell('/workspaces/team-b/providers');

    expect(screen.getByTestId('workspace-switcher')).toHaveTextContent(
      'team-b',
    );
    expect(navLinks()).toEqual([
      ['Requests', '/proposals'],
      ['Agents', '/workspaces/team-b/sandboxes'],
      ['Templates', '/workspaces/team-b/templates'],
      ['Connections', '/workspaces/team-b/providers'],
      ['Connection types', '/workspaces/team-b/profiles'],
      ['Workspaces', '/workspaces'],
      ['People', '/workspaces/team-b/members'],
    ]);
    expect(currentNavItem()).toHaveTextContent(/^Connections$/);
  });

  it('adds what applies everywhere for a platform admin', () => {
    mockIsPlatformAdmin = true;
    renderShell('/workspaces/team-a/sandboxes');

    expect(navLinks()).toEqual([
      ['Requests', '/proposals'],
      ['Agents', '/workspaces/team-a/sandboxes'],
      ['Templates', '/workspaces/team-a/templates'],
      ['Connections', '/workspaces/team-a/providers'],
      ['Connection types', '/workspaces/team-a/profiles'],
      ['Shared types', '/provider-profiles'],
      ['Rules for every agent', '/global-policy'],
      ['This Mac', '/gateway'],
      ['Workspaces', '/workspaces'],
      ['People', '/workspaces/team-a/members'],
      ['Settings', '/settings'],
    ]);
  });

  // Without sign-in there is one person, and nobody to add.
  it('has no People where nobody signs in', () => {
    mockIsAuthDisabled = true;
    renderShell('/workspaces/team-a/sandboxes');
    expect(primaryNav().queryByRole('link', { name: 'People' })).toBeNull();
  });

  // A platform page belongs to no workspace. The navigation stays in the one
  // last worked in, and none of its entries is the current page.
  it('stays in the last workspace on a platform page', () => {
    mockIsPlatformAdmin = true;
    const first = renderShell('/workspaces/team-b/sandboxes');
    first.unmount();
    renderShell('/gateway');

    expect(screen.getByTestId('workspace-switcher')).toHaveTextContent(
      'team-b',
    );
    expect(currentNavItem()).toHaveTextContent(/^This Mac$/);
  });

  it('starts in the first workspace when none was worked in', () => {
    renderShell('/settings');
    expect(navLinks()).toContainEqual([
      'Agents',
      '/workspaces/team-a/sandboxes',
    ]);
  });

  it('has nothing of a workspace for someone with none', () => {
    workspaces();
    renderShell('/workspaces');
    expect(screen.queryByTestId('workspace-switcher')).not.toBeInTheDocument();
    expect(navLinks()).toEqual([
      ['Requests', '/proposals'],
      ['Workspaces', '/workspaces'],
    ]);
  });

  it('offers no switch between workspaces when there is one', () => {
    workspaces('default');
    renderShell('/workspaces/default/sandboxes');
    expect(screen.queryByTestId('workspace-switcher')).not.toBeInTheDocument();
  });

  // Each entry is current only on its own pages: an agent's page and the
  // create page are part of Agents.
  it.each([
    ['/workspaces/team-a/sandboxes/agent', 'Agents'],
    ['/workspaces/team-a/sandboxes/agent/details', 'Agents'],
    ['/workspaces/team-a/create-sandbox', 'Agents'],
    ['/workspaces/team-a/providers/claude', 'Connections'],
    ['/provider-profiles', 'Shared types'],
    ['/proposals', 'Requests'],
    ['/workspaces', 'Workspaces'],
  ])('marks the right entry as current on %s', (route, entry) => {
    mockIsPlatformAdmin = true;
    renderShell(route);
    expect(currentNavItem()).toHaveTextContent(new RegExp(`^${entry}$`));
  });

  // Changing the workspace keeps the place.
  it('switches workspace and stays on the same section', async () => {
    renderShell('/workspaces/team-a/providers');

    fireEvent.click(screen.getByTestId('workspace-switcher'));
    fireEvent.click(
      within(await screen.findByTestId('workspace-option-team-b')).getByRole(
        'option',
      ),
    );
    expect(screen.getByTestId('workspace-switcher')).toHaveTextContent(
      'team-b',
    );
    expect(currentNavItem()).toHaveAttribute(
      'href',
      '/workspaces/team-b/providers',
    );
  });

  // The last entry of the switcher is the way back to the list of
  // workspaces, for everyone, and there it holds no workspace.
  it('goes to the list of workspaces from the switcher', async () => {
    renderShell('/workspaces/team-b/providers');

    fireEvent.click(screen.getByTestId('workspace-switcher'));
    fireEvent.click(
      within(await screen.findByTestId('workspace-switcher-all')).getByRole(
        'option',
      ),
    );
    expect(await screen.findByTestId('workspace-switcher')).toHaveTextContent(
      'Select workspace',
    );
    expect(currentNavItem()).toHaveTextContent(/^Workspaces$/);
  });

  it('counts the requests that wait, live where the server says them', () => {
    mockSummary.totalPending = 2;
    const { unmount } = renderShell('/workspaces/team-a/sandboxes');
    const requests = () => primaryNav().getByRole('link', { name: /Requests/ });
    expect(requests()).toHaveAccessibleName('Requests, 2 waiting');
    unmount();

    mockLive = {
      connected: true,
      sandboxes: [],
      requests: [
        { id: '1', workspace: 'a', sandbox: 'b', agent: 'Codex', host: 'x' },
      ],
    };
    renderShell('/workspaces/team-a/sandboxes');
    expect(requests()).toHaveAccessibleName('Requests, 1 waiting');
  });

  // The shell reads it on every page, so at the navigation's pace, and not
  // at all for a user the gateway gives no role.
  it('reads the workspaces at the navigation pace', () => {
    renderShell('/workspaces');
    expect(mockUseWorkspaces).toHaveBeenCalledWith(undefined, {
      enabled: true,
      refetchInterval: NAV_COUNT_POLL_MS,
    });
  });

  it('does not ask for the workspaces of a user with no role', () => {
    mockIsUser = false;
    mockIsUnentitled = true;
    renderShell('/workspaces');
    expect(mockUseWorkspaces).toHaveBeenCalledWith(undefined, {
      enabled: false,
      refetchInterval: NAV_COUNT_POLL_MS,
    });
  });
});

describe('AppLayout in the Mac app', () => {
  const postMessage = jest.fn();
  const native = window as unknown as { webkit?: unknown };
  beforeEach(() => {
    postMessage.mockReset();
    native.webkit = { messageHandlers: { native: { postMessage } } };
  });
  afterEach(() => {
    delete native.webkit;
  });

  const inTopBar = (child: React.ReactNode) =>
    render(
      <MemoryRouter
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <AppLayout>
          <div className="os-top">{child}</div>
        </AppLayout>
      </MemoryRouter>,
    );

  it('moves the window when its top bar is grabbed, not its buttons', () => {
    inTopBar(
      <>
        <h1>Agents</h1>
        <button>
          <i>Find</i>
        </button>
      </>,
    );
    fireEvent.mouseDown(screen.getByText('Find'));
    expect(postMessage).not.toHaveBeenCalledWith({ type: 'drag' });
    fireEvent.mouseDown(screen.getByRole('heading', { name: 'Agents' }));
    expect(postMessage).toHaveBeenCalledWith({ type: 'drag' });
  });

  it('says when alerts are off, and leads to where they are turned on', () => {
    inTopBar(null);
    expect(screen.queryByText('Alerts are off')).toBeNull();
    act(() => {
      window.dispatchEvent(new CustomEvent('native-alerts', { detail: 'off' }));
    });
    fireEvent.click(screen.getByRole('button', { name: 'Alerts are off' }));
    expect(postMessage).toHaveBeenCalledWith({ type: 'alert-settings' });
  });
});

// Someone the gateway gives no role keeps their identity and the way out, and
// sees nothing that leads nowhere.
describe('AppLayout entitlement chrome', () => {
  it('has no navigation and no gateway health when unentitled', () => {
    mockIsUser = false;
    mockIsUnentitled = true;
    renderShell('/workspaces');

    expect(
      screen.queryByRole('navigation', { name: 'Primary navigation' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('gateway-status-region'),
    ).not.toBeInTheDocument();
    openMenu();
    expect(screen.getByTestId('view-identity')).toBeInTheDocument();
    expect(screen.getByTestId('logout')).toBeInTheDocument();
  });
});

// What `openshell whoami` prints, for the session the dashboard is using.
describe('AppLayout identity', () => {
  beforeEach(() => {
    mockUser = {
      subject: 'f3b1c2d4',
      displayName: 'Ada Lovelace',
      identityProvider: 'oidc',
      roles: ['openshell-user'],
      scopes: ['openid', 'sandbox:read'],
    };
  });

  it('names the user and what they may do', () => {
    renderShell('/workspaces');
    expect(screen.getByTestId('current-user')).toHaveTextContent(
      'Ada Lovelace',
    );
    expect(screen.getByTestId('current-user')).toHaveTextContent(
      'Standard user',
    );
  });

  it('says nothing of a user where nobody signs in', () => {
    mockIsAuthDisabled = true;
    renderShell('/workspaces');
    expect(screen.queryByTestId('current-user')).toBeNull();
    openMenu();
    expect(
      screen.getAllByRole('menuitem').map((item) => item.textContent),
    ).toEqual(['About']);
  });

  it('shows the signed-in identity from the menu, and closes it', () => {
    renderShell('/workspaces');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    pickFromMenu('view-identity');

    const dialog = within(
      screen.getByRole('dialog', { name: 'Signed-in identity' }),
    );
    expect(dialog.getByTestId('identity-subject')).toHaveTextContent(
      'f3b1c2d4',
    );
    expect(dialog.getByTestId('identity-name')).toHaveTextContent(
      'Ada Lovelace',
    );
    expect(dialog.getByTestId('identity-provider')).toHaveTextContent('oidc');
    expect(dialog.getByTestId('identity-roles')).toHaveTextContent(
      'openshell-user',
    );
    expect(dialog.getByTestId('identity-scopes')).toHaveTextContent('openid');

    const closeButtons = screen.getAllByRole('button', { name: 'Close' });
    fireEvent.click(closeButtons[closeButtons.length - 1]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('offers the identity even before the gateway has answered', () => {
    mockUser = undefined;
    renderShell('/workspaces');
    pickFromMenu('view-identity');
    expect(screen.getByTestId('identity-subject')).toHaveTextContent('None');
  });
});
