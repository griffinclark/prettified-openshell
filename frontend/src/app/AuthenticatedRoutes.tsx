import {
  Breadcrumb,
  BreadcrumbItem,
  EmptyState,
  EmptyStateActions,
  EmptyStateBody,
  EmptyStateFooter,
  PageBreadcrumb,
  PageSection,
} from '@patternfly/react-core';
import { LockIcon } from '@patternfly/react-icons';
import {
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';

import AllSandboxesPage from '../pages/AllSandboxesPage';
import AllWorkspacesPage from '../pages/AllWorkspacesPage';
import EntitlementPage from '../pages/EntitlementPage';
import GatewayOverviewPage from '../pages/GatewayOverviewPage';
import WorkspaceListPage from '../pages/WorkspaceListPage';
import WorkspaceDetailPage from '../pages/WorkspaceDetailPage';
import SandboxDetailPage from '../pages/SandboxDetailPage';
import ProviderDetailPage from '../pages/ProviderDetailPage';
import ProviderProfilesPage from '../pages/ProviderProfilesPage';
import GlobalPolicyPage from '../pages/GlobalPolicyPage';
import CreateSandboxPage from '../pages/CreateSandboxPage';
import SettingsPage from '../pages/SettingsPage';
import AgentsPage from '../frame/AgentsPage';
import RequestsPage from '../frame/RequestsPage';
import WorkspaceGate from '../components/WorkspaceGate';
import { useUserRole } from '../api/rbac';
import { useWorkspaces } from '../api/workspaces';
import { useI18n } from '../i18n';
import { sandboxPath } from '../utils/workspaceNames';
import AppLayout from './AppLayout';
import {
  NAV_SECTIONS,
  defaultWorkspace,
  recallWorkspace,
  sectionOfLegacyTab,
  sectionPath,
  type NavSection,
} from './workspaceScope';

const WorkspaceListRoute: React.FC = () => {
  const navigate = useNavigate();
  return (
    <WorkspaceListPage onSelect={(name) => navigate(`/workspaces/${name}`)} />
  );
};

// Where a page under one of a workspace's sections is: "Sandboxes > name".
// The workspace itself is in the navigation's switcher, so it is not
// repeated here.
const SectionCrumbs: React.FC<{
  workspace: string;
  section: NavSection;
  leaf: string;
}> = ({ workspace, section, leaf }) => {
  const { t } = useI18n('common');
  // Flat children, never a fragment: Breadcrumb puts the divider on each
  // child after the first with Children.map, which does not look inside a
  // fragment.
  return (
    <PageBreadcrumb>
      <Breadcrumb>
        <BreadcrumbItem
          render={({ className }) => (
            <Link className={className} to={sectionPath(workspace, section)}>
              {t(`nav.${section}`)}
            </Link>
          )}
        />
        <BreadcrumbItem isActive>{leaf}</BreadcrumbItem>
      </Breadcrumb>
    </PageBreadcrumb>
  );
};

// The bare workspace URL, and the `?tab=` links of the one-page workspace
// view it used to be, lead to the section's own page.
const WorkspaceHomeRedirect: React.FC = () => {
  const { workspace } = useParams<{ workspace: string }>();
  const [searchParams] = useSearchParams();
  if (!workspace) {
    return <Navigate to="/workspaces" replace />;
  }
  const { section, search } = sectionOfLegacyTab(searchParams.get('tab'));
  return (
    <Navigate to={`${sectionPath(workspace, section)}${search}`} replace />
  );
};

// Where signing in lands: the sandboxes of the workspace last worked in, or
// of the first there is. With no workspace at all, the list that says so.
const HomeRedirect: React.FC = () => {
  const { isUnentitled, isLoading: isRoleLoading } = useUserRole();
  const workspaces = useWorkspaces(undefined, {
    enabled: !isRoleLoading && !isUnentitled,
  });
  if (workspaces.isLoading || isRoleLoading) {
    return null;
  }
  const workspace = defaultWorkspace(
    (workspaces.data ?? []).map((w) => w.metadata.name),
    recallWorkspace(),
  );
  return (
    <Navigate
      to={workspace ? sectionPath(workspace, 'sandboxes') : '/workspaces'}
      replace
    />
  );
};

const WorkspaceSectionRoute: React.FC<{ section: NavSection }> = ({
  section,
}) => {
  const { workspace } = useParams<{ workspace: string }>();
  const navigate = useNavigate();
  if (!workspace) {
    return <Navigate to="/workspaces" replace />;
  }
  return (
    <WorkspaceDetailPage
      // A page per workspace and section: what one holds (a filter, an open
      // dialog) is not carried into another.
      key={`${workspace}/${section}`}
      workspace={workspace}
      section={section}
      onSelectSandbox={(name) =>
        navigate(`/workspaces/${workspace}/sandboxes/${name}`)
      }
      onSelectProvider={(name) =>
        navigate(`/workspaces/${workspace}/providers/${name}`)
      }
    />
  );
};

// The agents of a workspace, and the one that is selected.
const AgentsRoute: React.FC = () => {
  const { workspace = '', sandbox } = useParams<{
    workspace: string;
    sandbox: string;
  }>();
  const [searchParams] = useSearchParams();
  const tab = searchParams.get('tab');
  // An agent's page used to have tabs. Its requests are on the page itself
  // now, and the other tabs under its details.
  if (sandbox && tab) {
    const path = sandboxPath(workspace, sandbox);
    return (
      <Navigate
        to={
          tab === 'proposals'
            ? path
            : `${path}/details?tab=${encodeURIComponent(tab)}`
        }
        replace
      />
    );
  }
  if (!sandbox && searchParams.get('view') === 'table') {
    return <WorkspaceSectionRoute section="sandboxes" />;
  }
  return (
    <WorkspaceGate workspace={workspace}>
      <AgentsPage />
    </WorkspaceGate>
  );
};

const SandboxDetailRoute: React.FC = () => {
  const { t } = useI18n('agents');
  const { workspace = '', sandbox = '' } = useParams<{
    workspace: string;
    sandbox: string;
  }>();
  return (
    <>
      <PageBreadcrumb>
        <Breadcrumb>
          <BreadcrumbItem
            render={({ className }) => (
              <Link className={className} to={sandboxPath(workspace, sandbox)}>
                {sandbox}
              </Link>
            )}
          />
          <BreadcrumbItem isActive>{t('detail.allDetails')}</BreadcrumbItem>
        </Breadcrumb>
      </PageBreadcrumb>
      <SandboxDetailPage workspace={workspace} sandboxName={sandbox} />
    </>
  );
};

const CreateSandboxRoute: React.FC = () => {
  const { workspace } = useParams<{ workspace: string }>();
  const navigate = useNavigate();
  if (!workspace) {
    return <Navigate to="/workspaces" replace />;
  }
  return (
    <>
      <SectionCrumbs
        workspace={workspace}
        section="sandboxes"
        leaf="New agent"
      />
      {/* Read the workspace first, as its section pages do: someone who is
          not a member is told so, not given a form the gateway will refuse. */}
      <WorkspaceGate workspace={workspace}>
        <CreateSandboxPage
          workspace={workspace}
          onCreated={(name) =>
            navigate(`/workspaces/${workspace}/sandboxes/${name}`)
          }
          onCancel={() => navigate(sectionPath(workspace, 'sandboxes'))}
        />
      </WorkspaceGate>
    </>
  );
};

const ProviderDetailRoute: React.FC = () => {
  const { workspace, provider } = useParams<{
    workspace: string;
    provider: string;
  }>();
  if (!workspace || !provider) {
    return <Navigate to="/workspaces" replace />;
  }
  return (
    <>
      <SectionCrumbs
        workspace={workspace}
        section="providers"
        leaf={provider}
      />
      <ProviderDetailPage workspace={workspace} providerName={provider} />
    </>
  );
};

const AdminRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isPlatformAdmin, isLoading } = useUserRole();
  if (isLoading) {
    return null;
  }
  // Said, not redirected: a link someone shared, or a page a standard user
  // typed, otherwise lands on Workspaces with no word of why.
  if (!isPlatformAdmin) {
    return (
      <PageSection>
        <EmptyState
          variant="lg"
          titleText="This page needs a platform admin"
          icon={LockIcon}
          data-testid="admin-only-page"
        >
          <EmptyStateBody>
            Gateway-wide pages are for platform admins. You can work with the
            sandboxes, providers and members of the workspaces you belong to.
          </EmptyStateBody>
          <EmptyStateFooter>
            <EmptyStateActions>
              <Link to="/workspaces" data-testid="admin-only-workspaces-link">
                Go to workspaces
              </Link>
            </EmptyStateActions>
          </EmptyStateFooter>
        </EmptyState>
      </PageSection>
    );
  }
  return <>{children}</>;
};

const AuthenticatedRoutes: React.FC<{ sessionAlert?: React.ReactNode }> = ({
  sessionAlert,
}) => {
  const { isUnentitled, isLoading } = useUserRole();

  if (isLoading) {
    return null;
  }

  const content = isUnentitled ? (
    <EntitlementPage />
  ) : (
    <Routes>
      <Route
        path="/gateway"
        element={
          <AdminRoute>
            <GatewayOverviewPage />
          </AdminRoute>
        }
      />
      <Route
        path="/global-policy"
        element={
          <AdminRoute>
            <GlobalPolicyPage />
          </AdminRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <AdminRoute>
            <SettingsPage />
          </AdminRoute>
        }
      />
      {/* The lists across every workspace. Not in the navigation, which is
          about one workspace: the Gateway page links to them. */}
      <Route
        path="/sandboxes"
        element={
          <AdminRoute>
            <AllSandboxesPage />
          </AdminRoute>
        }
      />
      <Route
        path="/all-workspaces"
        element={
          <AdminRoute>
            <AllWorkspacesPage />
          </AdminRoute>
        }
      />
      {/* Not behind AdminRoute: a standard user answers the requests in the
          workspaces they are in. */}
      <Route path="/proposals" element={<RequestsPage />} />
      <Route
        path="/provider-profiles"
        element={
          <AdminRoute>
            <ProviderProfilesPage />
          </AdminRoute>
        }
      />
      <Route path="/workspaces" element={<WorkspaceListRoute />} />
      <Route
        path="/workspaces/:workspace"
        element={<WorkspaceHomeRedirect />}
      />
      <Route
        path="/workspaces/:workspace/sandboxes/:sandbox?"
        element={<AgentsRoute />}
      />
      {NAV_SECTIONS.filter((section) => section !== 'sandboxes').map(
        (section) => (
          <Route
            key={section}
            path={`/workspaces/:workspace/${section}`}
            element={<WorkspaceSectionRoute section={section} />}
          />
        ),
      )}
      {/* Proposals and services were pages of a workspace; they are on each
          sandbox's page now. */}
      {['proposals', 'services'].map((old) => (
        <Route
          key={old}
          path={`/workspaces/:workspace/${old}`}
          element={<WorkspaceHomeRedirect />}
        />
      ))}
      <Route
        path="/workspaces/:workspace/sandboxes/:sandbox/details"
        element={<SandboxDetailRoute />}
      />
      {/* Not under sandboxes/: a sandbox may be named anything a DNS label
          allows, "new" included. */}
      <Route
        path="/workspaces/:workspace/create-sandbox"
        element={<CreateSandboxRoute />}
      />
      <Route
        path="/workspaces/:workspace/providers/:provider"
        element={<ProviderDetailRoute />}
      />
      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );

  return <AppLayout sessionAlert={sessionAlert}>{content}</AppLayout>;
};

export default AuthenticatedRoutes;
