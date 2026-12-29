import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';

let mockIsPlatformAdmin = false;

jest.mock('../../api/gateway', () => ({
  useGatewayInfo: jest.fn(),
  useGatewayCompatibility: jest.fn(),
}));
jest.mock('../../api/auth', () => ({
  useCurrentUser: () => ({ data: { subject: 'user-1', roles: [] } }),
  useAuthConfig: () => ({ data: { place: 'This Mac' } }),
  useFeatureFlags: () => ({ globalPolicy: true, settings: true }),
}));
jest.mock('../../api/rbac', () => ({
  useUserRole: () => ({
    isPlatformAdmin: mockIsPlatformAdmin,
    isUser: true,
    isUnentitled: false,
  }),
}));
// The shell counts the rules waiting for a decision for its Requests entry.
jest.mock('../../api/draftSummary', () => ({
  useAllWorkspacesDraftSummary: () => ({ totalPending: 0, items: [] }),
  useWorkspacesDraftSummaries: () => ({ totalPending: 0, items: [] }),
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

import AppLayout from '../AppLayout';
import { useGatewayCompatibility, useGatewayInfo } from '../../api/gateway';

const mockUseGatewayInfo = useGatewayInfo as jest.Mock;
const mockUseGatewayCompatibility = useGatewayCompatibility as jest.Mock;

// What a gateway with roles answers a user who is not a platform admin when
// the shell asks it for gateway info: a refusal. The health in the masthead
// must not depend on it.
const refuseGatewayInfo = () =>
  mockUseGatewayInfo.mockReturnValue({
    isLoading: false,
    isError: true,
    error: Object.assign(new Error("role 'openshell-admin' required"), {
      status: 403,
    }),
    data: undefined,
  });

const answerHealth = (healthy: boolean) =>
  mockUseGatewayCompatibility.mockReturnValue({
    isLoading: false,
    isError: false,
    error: null,
    data: {
      gatewayVersion: '0.1.2',
      healthy,
      compatibility: { status: 'supported' },
    },
  });

const renderShell = (page: React.ReactNode = <h1>Workspaces</h1>) =>
  render(
    <MemoryRouter
      initialEntries={['/workspaces']}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <AppLayout>{page}</AppLayout>
    </MemoryRouter>,
  );

const health = () => screen.getByTestId('gateway-status-indicator');

// The TUI shows the gateway's health to every user. The dashboard showed it
// on the Gateway page only, which a user who is not a platform admin cannot
// open.
describe('AppLayout gateway health', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsPlatformAdmin = false;
    refuseGatewayInfo();
  });

  it('shows the health to a user who is not a platform admin', () => {
    answerHealth(true);
    renderShell();

    // Gateway info is the Gateway page's, and a gateway with roles refuses
    // it to this user: the shell does not ask for it at all...
    expect(mockUseGatewayInfo).not.toHaveBeenCalled();
    // ...and the health is there all the same.
    expect(health()).toHaveTextContent('Connected');
    // The Gateway page is still not offered to this user.
    expect(
      screen.queryByRole('link', { name: 'This Mac' }),
    ).not.toBeInTheDocument();
  });

  it('shows it to a platform admin as well', () => {
    mockIsPlatformAdmin = true;
    answerHealth(false);
    renderShell();

    expect(health()).toHaveTextContent('OpenShell has a problem');
  });

  it('says the gateway is unreachable when the health request fails for that reason', () => {
    mockUseGatewayCompatibility.mockReturnValue({
      isLoading: false,
      isError: true,
      error: Object.assign(new Error('OpenShell gateway is unreachable'), {
        status: 502,
        code: 'gateway_unavailable',
      }),
      // The answer from before the gateway went away.
      data: {
        gatewayVersion: '0.1.2',
        healthy: true,
        compatibility: { status: 'supported' },
      },
    });
    renderShell();

    expect(health()).toHaveTextContent('Can’t reach OpenShell');
  });

  // The shell stays mounted while the routes change under it, so the status
  // is announced when it changes and not again on every page.
  it('keeps the same status region across navigation', () => {
    answerHealth(true);
    renderShell(
      <Routes>
        <Route
          path="/workspaces"
          element={
            <Link to="/workspaces/default" data-testid="open-workspace">
              default
            </Link>
          }
        />
        <Route
          path="/workspaces/:workspace"
          element={<div data-testid="workspace-page" />}
        />
      </Routes>,
    );
    const region = screen.getByTestId('gateway-status-region');

    fireEvent.click(screen.getByTestId('open-workspace'));

    expect(screen.getByTestId('workspace-page')).toBeInTheDocument();
    expect(screen.getByTestId('gateway-status-region')).toBe(region);
  });
});
