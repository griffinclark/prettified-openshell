import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let mockIsPlatformAdmin = true;

jest.mock('../../api/rbac', () => ({
  useUserRole: () => ({
    isPlatformAdmin: mockIsPlatformAdmin,
    isUser: true,
    isUnentitled: false,
    isLoading: false,
  }),
}));
jest.mock('../../api/auth', () => ({
  useAuthConfig: () => ({ data: { authDisabled: false } }),
  useCurrentUser: () => ({
    data: { subject: 'user-1', roles: ['openshell-user'] },
  }),
  useFeatureFlags: () => ({ globalPolicy: true, settings: true }),
}));
jest.mock('../../api/gateway', () => ({
  useGatewayInfo: () => ({ data: undefined }),
  useGatewayCompatibility: () => ({ data: undefined, isLoading: true }),
}));
// The shell counts the rules waiting for a decision for its Proposals badge.
jest.mock('../../api/draftSummary', () => ({
  useAllWorkspacesDraftSummary: () => ({ totalPending: 0, items: [] }),
  useWorkspacesDraftSummaries: () => ({ totalPending: 0, items: [] }),
  useWorkspaceDraftSummary: () => ({ totalPending: 0, items: [] }),
}));
// The shell counts sandboxes and workspaces for their nav badges. The real
// allWorkspaces module stays for the pages this file loads; only the counts
// are stubbed.
jest.mock('../../api/allWorkspaces', () => ({
  ...jest.requireActual('../../api/allWorkspaces'),
  useAllSandboxes: () => ({ data: [] }),
}));
jest.mock('../../api/workspaces', () => ({
  useWorkspaces: () => ({ data: [] }),
}));
// The shells have their own tests.
jest.mock('../../frame/FrameDock', () => ({
  __esModule: true,
  default: () => null,
}));
// So has the stream of live updates.
jest.mock('../../frame/live', () => ({
  LiveProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  useLive: () => undefined,
}));

// The pages fetch their own data and have their own specs. Here each one only
// says that it is the page on screen.
const mockPage = (name: string) => ({
  __esModule: true,
  default: () => <div data-testid={`page-${name}`} />,
});
jest.mock('../../pages/ProviderProfilesPage', () =>
  mockPage('provider-profiles'),
);
jest.mock('../../pages/WorkspaceListPage', () => mockPage('workspaces'));
jest.mock('../../pages/GatewayOverviewPage', () => mockPage('gateway'));
jest.mock('../../pages/WorkspaceDetailPage', () => mockPage('workspace'));
jest.mock('../../pages/SandboxDetailPage', () => mockPage('sandbox'));
jest.mock('../../pages/ProviderDetailPage', () => mockPage('provider'));
jest.mock('../../pages/GlobalPolicyPage', () => mockPage('global-policy'));
jest.mock('../../pages/SettingsPage', () => mockPage('settings'));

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

const nav = () =>
  screen.getByRole('navigation', { name: 'Primary navigation' });

// The platform's provider profiles are a platform-admin page, registered and
// gated the way Global policy and Settings are.
describe('the provider profiles page', () => {
  it('is in the navigation and on its route for a platform admin', () => {
    mockIsPlatformAdmin = true;
    renderAt('/provider-profiles');

    const link = within(nav()).getByRole('link', {
      name: 'Shared types',
    });
    expect(link).toHaveAttribute('href', '/provider-profiles');
    expect(link).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('page-provider-profiles')).toBeInTheDocument();
  });

  it('is neither for anyone else', () => {
    mockIsPlatformAdmin = false;
    renderAt('/provider-profiles');

    expect(
      within(nav()).queryByRole('link', {
        name: 'Shared connection types',
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('page-provider-profiles'),
    ).not.toBeInTheDocument();
    // Told why, with the way to where every user may be, as on the other
    // admin pages.
    expect(screen.getByTestId('admin-only-page')).toBeInTheDocument();
  });
});
