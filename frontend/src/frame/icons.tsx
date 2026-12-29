// The frame's icons, drawn on a 16 unit grid with one line weight, so that
// they sit together the way a Mac app's do.
const PATHS = {
  bell: <path d="M4 11V7a4 4 0 0 1 8 0v4l1.2 1.5H2.8zM6.7 14.5h2.6" />,
  bot: (
    <>
      <rect x="2.5" y="5" width="11" height="8" rx="2.5" />
      <path d="M8 5V2.5M6 8.3v1.4M10 8.3v1.4" />
    </>
  ),
  stack: <path d="M8 2l6 3-6 3-6-3zM2 8.2l6 3 6-3M2 11.2l6 3 6-3" />,
  link: (
    <path d="M6.5 9.5l3-3M7 5l1.6-1.6a2.8 2.8 0 0 1 4 4L11 9M9 11l-1.6 1.6a2.8 2.8 0 0 1-4-4L5 7" />
  ),
  shield: (
    <path d="M8 1.8l5.2 2v4c0 3.2-2.2 5.2-5.2 6.4-3-1.2-5.2-3.2-5.2-6.4v-4zM5.8 8l1.6 1.6 2.9-3" />
  ),
  types: (
    <>
      <rect x="2.5" y="3" width="11" height="4" rx="1.2" />
      <rect x="2.5" y="9" width="11" height="4" rx="1.2" />
      <path d="M5 5h.01M5 11h.01" />
    </>
  ),
  mac: (
    <>
      <rect x="3" y="3" width="10" height="7.5" rx="1.2" />
      <path d="M1.3 13h13.4" />
    </>
  ),
  net: (
    <>
      <rect x="6" y="2" width="4" height="3.4" rx="1" />
      <rect x="1.8" y="10.6" width="4" height="3.4" rx="1" />
      <rect x="10.2" y="10.6" width="4" height="3.4" rx="1" />
      <path d="M8 5.4V8M3.8 10.6V8h8.4v2.6" />
    </>
  ),
  settings: (
    <>
      <path d="M2 5h5.5M11.5 5H14M2 11h2.5M8.5 11H14" />
      <circle cx="9.5" cy="5" r="1.8" />
      <circle cx="6.5" cy="11" r="1.8" />
    </>
  ),
  folders: (
    <path d="M4.5 5V3.5a1 1 0 0 1 1-1H8L9.5 4H13a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1M2 6.5a1 1 0 0 1 1-1h2.5L7 7h3.5a1 1 0 0 1 1 1v4.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />
  ),
  people: (
    <>
      <circle cx="6" cy="5.5" r="2.5" />
      <path d="M1.5 13.5c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4M10.5 3.3a2.5 2.5 0 0 1 0 4.4M12 9.9c1.5.5 2.5 1.8 2.5 3.6" />
    </>
  ),
  plus: <path d="M8 3v10M3 8h10" />,
  find: (
    <>
      <circle cx="7" cy="7" r="4.3" />
      <path d="M10.3 10.3l3.4 3.4" />
    </>
  ),
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  terminal: (
    <>
      <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2" />
      <path d="M4.6 6l2 2-2 2M8.6 10h2.8" />
    </>
  ),
  stop: <rect className="os-fill" x="4" y="4" width="8" height="8" rx="1.5" />,
  play: <path className="os-fill" d="M5 3.5v9l7.5-4.5z" />,
  more: (
    <>
      <circle className="os-fill" cx="3.5" cy="8" r="1.3" />
      <circle className="os-fill" cx="8" cy="8" r="1.3" />
      <circle className="os-fill" cx="12.5" cy="8" r="1.3" />
    </>
  ),
  chevron: <path d="M6 3.5L10.5 8 6 12.5" />,
  down: <path d="M3.5 6L8 10.5 12.5 6" />,
  folder: (
    <path d="M2 4.5a1 1 0 0 1 1-1h3L7.5 5H13a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />
  ),
  file: <path d="M4 2h5l3 3v9H4zM9 2v3h3" />,
  download: <path d="M8 2.5v7M5 7l3 3 3-3M3 13h10" />,
  globe: (
    <>
      <circle cx="8" cy="8" r="6" />
      <path d="M2 8h12M8 2c2.6 2.5 2.6 9.5 0 12M8 2c-2.6 2.5-2.6 9.5 0 12" />
    </>
  ),
  check: <path d="M3.5 8.5l3 3 6-7" />,
  blocked: (
    <>
      <circle cx="8" cy="8" r="5.7" />
      <path d="M4 4l8 8" />
    </>
  ),
  'Claude Code': <path d="M8 3v10M3.7 5.5l8.6 5M12.3 5.5l-8.6 5" />,
  Codex: <path d="M8 2.5l4.8 2.75v5.5L8 13.5l-4.8-2.75v-5.5z" />,
  OpenCode: <path d="M6 3.5H3.5v9H6M10 3.5h2.5v9H10" />,
  shell: <path d="M4 5l3 3-3 3M8.5 11.5H12" />,
} as const;

export type IconName = keyof typeof PATHS;

export const Icon: React.FC<{ name: IconName; className?: string }> = ({
  name,
  className,
}) => (
  <svg
    viewBox="0 0 16 16"
    aria-hidden="true"
    className={`os-icon ${className ?? ''}`}
  >
    {PATHS[name]}
  </svg>
);

// The icon of an agent, by its name. One we have no drawing for gets the
// robot, and a sandbox without an agent a prompt.
export const agentIcon = (agent: string | undefined): IconName => {
  if (!agent) {
    return 'shell';
  }
  return agent === 'Claude Code' || agent === 'Codex' || agent === 'OpenCode'
    ? agent
    : 'bot';
};
