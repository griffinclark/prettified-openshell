export default {
  // The names in the sidebar, which the pages they lead to carry too. The
  // command line's own names are in the comments.
  nav: {
    agentsGroup: 'Agents',
    // Proposals, or draft policy.
    proposals: 'Requests',
    proposalsWaiting: 'Requests, {{count}} waiting',
    // Sandboxes.
    sandboxes: 'Agents',
    templates: 'Templates',
    accessGroup: 'Access',
    // Providers.
    providers: 'Connections',
    // Provider profiles: a workspace's own, and the platform's.
    profiles: 'Connection types',
    providerProfiles: 'Shared types',
    // The gateway-global policy.
    globalPolicy: 'Rules for every agent',
    // Over the gateway's entry, which is named after where it runs.
    placeGroup: 'Runs on',
    generalGroup: 'General',
    workspaces: 'Workspaces',
    members: 'People',
    settings: 'Settings',
    // The switcher above the entries.
    workspace: 'Workspace',
    selectWorkspace: 'Select workspace',
    // The switcher's last entry, which leads to the list of workspaces.
    allWorkspaces: 'All workspaces',
    primary: 'Primary navigation',
  },
  header: {
    more: 'More',
    about: 'About',
    roleAdmin: 'Platform admin',
    roleUser: 'Standard user',
    userFallback: 'User',
    copySubject: 'Copy my subject ID',
    identity: 'My identity',
    logOut: 'Log out',
    alertsOff: 'Alerts are off',
    alertsOffHint: 'Turn them on in System Settings',
  },
  identity: {
    title: 'Signed-in identity',
    subject: 'Subject',
    name: 'Name',
    provider: 'Identity provider',
    roles: 'Roles',
    scopes: 'Scopes',
    none: 'None',
    close: 'Close',
  },
  // The About dialog, from the menu under the navigation.
  about: {
    productName: 'OpenShell Dashboard',
    trademark: 'Apache-2.0 license.',
    brandAlt: 'OpenShell Dashboard',
    // What identifies a build. It has no version number of its own to show:
    // it is for one gateway release line, and it is made from one commit.
    builtForGateway: 'Built for gateway',
    // {{line}} is the gateway release line as major.minor, so this reads
    // "0.1.x": every gateway release whose version starts with those numbers.
    gatewayLine: '{{line}}.x',
    dashboardCommit: 'Dashboard commit',
    gatewayVersion: 'Gateway version',
    unknown: 'Unknown',
  },
  gatewayCompatibility: {
    unsupported: {
      title: 'This dashboard does not support this gateway version',
      // {{line}} is the gateway release line as major.minor, so "{{line}}.x"
      // reads "0.1.x": every release whose version starts with those numbers.
      body: "This dashboard is built for OpenShell gateway {{line}}.x. This gateway reports {{version}}. Pages might fail to load or show errors that don't explain the cause. Use a gateway {{line}}.x release, or a dashboard release built for gateway {{version}}.",
    },
  },
  // What the gateway's own health check says, shown under the navigation.
  gatewayHealth: {
    healthy: 'Connected',
    notHealthy: 'OpenShell has a problem',
    unreachable: 'Can’t reach OpenShell',
    unknown: 'Can’t tell if OpenShell is up',
  },
  logs: {
    autoRefresh: 'Auto-refresh',
    updatesOff: 'Automatic log updates are off.',
    pollingTitle: 'Using polling',
    pollingDescription:
      'Streaming is unavailable. Logs refresh every {{seconds}} seconds until you retry streaming.',
    pollingPaused: 'Streaming is unavailable. Automatic log updates are off.',
    pollingFailed:
      'Automatic log updates stopped after an error. Press Retry to resume.',
    retryStream: 'Retry stream',
    loadErrorTitle: "Couldn't load logs",
    refreshErrorTitle: "Couldn't refresh the logs",
  },
  actions: {
    retry: 'Retry',
  },
  pagination: {
    itemsPerPage: 'Items per page',
    perPage: '{{count}} per page',
    previous: 'Go to previous page',
    next: 'Go to next page',
    previousText: 'Previous',
    nextText: 'Next',
    page: 'Page {{number}}',
    topNavigation: 'Top pagination',
    bottomNavigation: 'Bottom pagination',
    loaded: 'Page {{number}} loaded',
    sandboxResults: 'Sandbox results',
    workspaceResults: 'Workspace results',
    resourceResults: '{{title}} results',
  },
  // The platform's provider profiles page.
  providerProfiles: {
    title: 'Shared connection types',
    description:
      "What connections are made from, for every workspace: models, code hosts and other services. A workspace's own type with the same ID takes precedence there. The command line calls these platform provider profiles.",
  },
} as const;
