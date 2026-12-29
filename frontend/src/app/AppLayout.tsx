import { useEffect, useState } from 'react';
import {
  AboutModal,
  Content,
  DescriptionList,
  DescriptionListDescription,
  DescriptionListGroup,
  DescriptionListTerm,
  Page,
  PageSection,
} from '@patternfly/react-core';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import openshellLogo from '../assets/openshell-logo-dark.svg';
import { useAuthConfig, useCurrentUser, useFeatureFlags } from '../api/auth';
import { useGatewayCompatibility } from '../api/gateway';
import { useUserRole } from '../api/rbac';
import { useWorkspaces } from '../api/workspaces';
import CurrentUserModal from '../components/CurrentUserModal';
import GatewayCompatibilityAlert from '../components/GatewayCompatibilityAlert';
import GatewayStatusIndicator from '../components/GatewayStatusIndicator';
import { BUILD_COMMIT, NAV_COUNT_POLL_MS } from '../constants';
import FrameDock from '../frame/FrameDock';
import { Icon } from '../frame/icons';
import type { IconName } from '../frame/icons';
import { LiveProvider, useLive } from '../frame/live';
import {
  isNative,
  tellNative,
  useNativeAlertsOff,
  useNativeOpen,
} from '../frame/native';
import { ShellsProvider } from '../frame/shells';
import useMenu from '../frame/useMenu';
import useWaitingAgents from '../frame/useWaitingAgents';
import { useI18n } from '../i18n';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import { logout } from './logout';
import {
  defaultWorkspace,
  recallWorkspace,
  rememberWorkspace,
  scopeOfLocation,
  sectionPath,
  type NavSection,
} from './workspaceScope';

type AppLayoutProps = {
  children: React.ReactNode;
  sessionAlert?: React.ReactNode;
};

// One entry of the sidebar.
type NavEntry = {
  id: string;
  icon: IconName;
  label: string;
  to: string;
  isActive: boolean;
  count?: number;
};

const SECTION_ICON: Record<NavSection, IconName> = {
  sandboxes: 'bot',
  templates: 'stack',
  providers: 'link',
  profiles: 'types',
  members: 'people',
};

// The frame around every page: the sidebar, the page, and the shells under
// it.
const Frame: React.FC<AppLayoutProps> = ({ children, sessionAlert }) => {
  const { t } = useI18n('common');
  const { t: tAgents } = useI18n('agents');
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useNativeOpen();
  const areAlertsOff = useNativeAlertsOff();
  const user = useCurrentUser({ notifySessionExpired: false });
  const auth = useAuthConfig().data;
  const {
    isPlatformAdmin,
    isUser,
    isUnentitled,
    isLoading: isRoleLoading,
  } = useUserRole();
  const features = useFeatureFlags();
  // The release line this build is for comes from the BFF, which has it
  // compiled in, so it is known in every image whatever built it. Read from
  // the route every signed-in user may call; the notice and the sidebar keep
  // the same query fresh. Gateway info is not read here: a gateway with roles
  // refuses it to anyone who is not a platform admin, and the shell is
  // mounted for everyone.
  const compatibility = useGatewayCompatibility().data;
  const builtForLine = compatibility?.compatibility?.supportedLine;
  const live = useLive();
  const waiting = useWaitingAgents(!live && !isUnentitled);
  const [isAboutOpen, setAboutOpen] = useState(false);
  const [isIdentityOpen, setIdentityOpen] = useState(false);
  const menu = useMenu();
  const isSignedIn = !auth?.authDisabled;

  // The workspaces the signed-in user can see, for the switcher. The same
  // unfiltered list the Workspaces page reads, so looking at that list is
  // not a second poll. The gateway answers each user with the workspaces
  // they are in. A user with no role is shown the entitlement page and no
  // navigation, so nothing is asked for them.
  const { data: workspaces } = useWorkspaces(undefined, {
    enabled: !isRoleLoading && !isUnentitled,
    refetchInterval: NAV_COUNT_POLL_MS,
  });

  // The workspace the navigation is in: the one the URL names, else, on a
  // page of no workspace, the one last worked in. On the list of workspaces
  // the switcher has none chosen.
  const here = scopeOfLocation(pathname);
  const workspaceNames = (workspaces ?? []).map((w) => w.metadata.name);
  const workspace =
    here.workspace ?? defaultWorkspace(workspaceNames, recallWorkspace());
  useEffect(() => {
    if (here.workspace) rememberWorkspace(here.workspace);
  }, [here.workspace]);

  // An entry is the current one only while the URL is in the workspace: on a
  // page of no workspace none of the workspace's entries is.
  const sections = (...names: NavSection[]): NavEntry[] =>
    workspace
      ? names.map((section) => ({
          id: `section-${section}`,
          icon: SECTION_ICON[section],
          label: t(`nav.${section}`),
          to: sectionPath(workspace, section),
          isActive: !!here.workspace && here.section === section,
        }))
      : [];
  const page = (
    icon: IconName,
    label: string,
    to: string,
    isShown = true,
  ): NavEntry[] =>
    isShown
      ? [{ id: `page-${to}`, icon, label, to, isActive: pathname === to }]
      : [];

  const place = auth?.place ?? tAgents('place.gateway');
  const groups: { label: string; entries: NavEntry[] }[] = [
    {
      label: t('nav.agentsGroup'),
      entries: [
        ...page(
          'bell',
          t('nav.proposals'),
          '/proposals',
          features.draftPolicy !== false,
        ).map((entry) => ({
          ...entry,
          count: live ? live.requests.length : waiting.total,
        })),
        ...sections('sandboxes', 'templates'),
      ],
    },
    {
      label: t('nav.accessGroup'),
      entries: [
        ...sections('providers', 'profiles'),
        ...page(
          'types',
          t('nav.providerProfiles'),
          '/provider-profiles',
          isPlatformAdmin,
        ),
        ...page(
          'shield',
          t('nav.globalPolicy'),
          '/global-policy',
          isPlatformAdmin && features.globalPolicy,
        ),
      ],
    },
    {
      label: t('nav.placeGroup'),
      entries: page(
        place === tAgents('place.thisMac') ? 'mac' : 'net',
        place,
        '/gateway',
        isPlatformAdmin,
      ),
    },
    {
      label: t('nav.generalGroup'),
      entries: [
        ...page('folders', t('nav.workspaces'), '/workspaces'),
        ...(isSignedIn ? sections('members') : []),
        ...page(
          'settings',
          t('nav.settings'),
          '/settings',
          isPlatformAdmin && features.settings,
        ),
      ],
    },
  ];

  // Changing the workspace keeps the place: Connections of one becomes
  // Connections of the other.
  const switchTo = (next: string) =>
    navigate(sectionPath(next, here.section ?? 'sandboxes'));

  // The Mac app's window has no title bar of its own: the tops of the panes
  // are, but for what can be used in them.
  const grab = (event: React.MouseEvent) => {
    const target = event.target as Element;
    if (
      event.button === 0 &&
      target.closest('.os-top, .os-side-top') &&
      !target.closest('a, button, input, [role=menu]')
    ) {
      tellNative({ type: 'drag' });
    }
  };

  return (
    // Only the pointer moves a window; the keyboard has the Window menu.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      className={`os-window ${isNative() ? 'os-native' : ''}`}
      onMouseDown={isNative() ? grab : undefined}
    >
      <div className="os-side">
        <div className="os-side-top" />
        {!isUnentitled && (
          <nav aria-label={t('nav.primary')}>
            {workspaceNames.length > 1 && (
              <WorkspaceSwitcher
                workspaceNames={workspaceNames}
                selected={pathname === '/workspaces' ? undefined : workspace}
                onSelect={switchTo}
                onShowAll={() => navigate('/workspaces')}
              />
            )}
            {groups
              .filter(({ entries }) => entries.length > 0)
              .map(({ label, entries }) => (
                <div key={label} role="group" aria-label={label}>
                  <p aria-hidden="true">{label}</p>
                  <ul>
                    {entries.map((entry) => (
                      <li key={entry.id}>
                        <Link
                          to={entry.to}
                          aria-current={entry.isActive ? 'page' : undefined}
                          aria-label={
                            entry.count
                              ? t('nav.proposalsWaiting', {
                                  count: entry.count,
                                })
                              : undefined
                          }
                          data-testid={`nav-${entry.id}`}
                        >
                          <Icon name={entry.icon} />
                          <span>{entry.label}</span>
                          {!!entry.count && (
                            <span className="os-count">{entry.count}</span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </nav>
        )}
        <div className="os-side-end">
          <div className="os-side-status">
            {isSignedIn && (
              <span className="os-user" data-testid="current-user">
                {user.data?.displayName ||
                  user.data?.subject ||
                  t('header.userFallback')}
                {!isRoleLoading && (isPlatformAdmin || isUser) && (
                  <span className="os-mute" data-testid="role-badge">
                    {t(
                      isPlatformAdmin ? 'header.roleAdmin' : 'header.roleUser',
                    )}
                  </span>
                )}
              </span>
            )}
            {!isUnentitled && <GatewayStatusIndicator />}
            {areAlertsOff && (
              <button
                type="button"
                className="os-alerts-off"
                title={t('header.alertsOffHint')}
                onClick={() => tellNative({ type: 'alert-settings' })}
              >
                {t('header.alertsOff')}
              </button>
            )}
          </div>
          <div className="os-menu-anchor" ref={menu.anchor}>
            <button
              type="button"
              className="os-round os-bare"
              aria-label={t('header.more')}
              title={t('header.more')}
              data-testid="frame-menu"
              {...menu.button}
            >
              <Icon name="more" />
            </button>
            {menu.isOpen && (
              <div
                className="os-menu os-above"
                aria-label={t('header.more')}
                {...menu.list}
              >
                <button
                  type="button"
                  role="menuitem"
                  data-testid="about-menu-item"
                  onClick={() => setAboutOpen(true)}
                >
                  {t('header.about')}
                </button>
                {isSignedIn && (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="view-identity"
                      onClick={() => setIdentityOpen(true)}
                    >
                      {t('header.identity')}
                    </button>
                    {user.data?.subject && (
                      <button
                        type="button"
                        role="menuitem"
                        data-testid="copy-subject"
                        onClick={() =>
                          void navigator.clipboard.writeText(
                            user.data?.subject ?? '',
                          )
                        }
                      >
                        {t('header.copySubject')}
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      data-testid="logout"
                      onClick={() => logout()}
                    >
                      {t('header.logOut')}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
      <Page className="os-main">
        {sessionAlert && <PageSection>{sessionAlert}</PageSection>}
        {/* Above every route, so an unsupported gateway is explained on the
            same screen as the errors it causes, for every signed-in user. It
            lives here rather than in a page so that it stays mounted across
            navigation and is announced once, when it appears. The title is
            not a heading: it sits above each page's h1, where a heading would
            break the outline. Wrapped in a section only when shown. */}
        <GatewayCompatibilityAlert
          component="div"
          wrapper={(alert) => <PageSection>{alert}</PageSection>}
        />
        {children}
      </Page>
      {!isUnentitled && <FrameDock workspace={workspace} />}
      <CurrentUserModal
        user={user.data}
        isOpen={isIdentityOpen}
        onClose={() => setIdentityOpen(false)}
      />
      <AboutModal
        isOpen={isAboutOpen}
        onClose={() => setAboutOpen(false)}
        productName={t('about.productName')}
        trademark={t('about.trademark')}
        brandImageSrc={openshellLogo}
        brandImageAlt={t('about.brandAlt')}
      >
        <Content>
          <DescriptionList
            isCompact
            isAutoFit
            autoFitMinModifier={{ default: '200px' }}
          >
            {/* A build has no version number to show: the image is built
                before a release is cut and only given more tags afterwards.
                What is true of it is the gateway release line it is for, and
                the commit it is made from when the build was told. */}
            <DescriptionListGroup>
              <DescriptionListTerm>
                {t('about.builtForGateway')}
              </DescriptionListTerm>
              <DescriptionListDescription data-testid="about-gateway-line">
                {builtForLine
                  ? t('about.gatewayLine', { line: builtForLine })
                  : t('about.unknown')}
              </DescriptionListDescription>
            </DescriptionListGroup>
            {BUILD_COMMIT && (
              <DescriptionListGroup>
                <DescriptionListTerm>
                  {t('about.dashboardCommit')}
                </DescriptionListTerm>
                <DescriptionListDescription data-testid="about-dashboard-commit">
                  {BUILD_COMMIT}
                </DescriptionListDescription>
              </DescriptionListGroup>
            )}
            <DescriptionListGroup>
              <DescriptionListTerm>
                {t('about.gatewayVersion')}
              </DescriptionListTerm>
              <DescriptionListDescription>
                {compatibility?.gatewayVersion || t('about.unknown')}
              </DescriptionListDescription>
            </DescriptionListGroup>
          </DescriptionList>
        </Content>
      </AboutModal>
    </div>
  );
};

const AppLayout: React.FC<AppLayoutProps> = (props) => (
  <LiveProvider>
    <ShellsProvider>
      <Frame {...props} />
    </ShellsProvider>
  </LiveProvider>
);

export default AppLayout;
