import { Link } from 'react-router-dom';

import { useAuthConfig, useFeatureFlags } from '../api/auth';
import { useI18n } from '../i18n';
import type { Sandbox } from '../types';
import { formatTimestamp } from '../utils/formatters';
import { formatCommand } from '../utils/sandboxOptions';
import { sandboxPath } from '../utils/workspaceNames';
import { agentName } from './agent';

// How the agent's sandbox was set up, and the way to everything else about
// it.
const SetupView: React.FC<{ workspace: string; sandbox: Sandbox }> = ({
  workspace,
  sandbox,
}) => {
  const { t } = useI18n('agents');
  const features = useFeatureFlags();
  const place = useAuthConfig().data?.place ?? t('place.gateway');
  const { metadata, spec, createdFromWorkloadTemplate } = sandbox;
  const details = `${sandboxPath(workspace, metadata.name)}/details`;

  const rows: [string, React.ReactNode][] = [
    [t('setup.agent'), agentName(sandbox) ?? t('setup.noAgent')],
    [t('setup.runsOn'), place],
    [t('setup.workspace'), workspace],
    [t('setup.image'), spec.image && <code>{spec.image}</code>],
    [t('setup.template'), createdFromWorkloadTemplate?.name],
    [
      t('setup.command'),
      spec.command && <code>{formatCommand(spec.command)}</code>,
    ],
    [t('setup.created'), formatTimestamp(metadata.createdAtMs)],
  ];

  return (
    <>
      <h2>{t('setup.title')}</h2>
      <div className="os-group">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div className="os-group-row os-pair" key={label}>
              <span className="os-mute">{label}</span>
              <span>{value}</span>
            </div>
          ))}
      </div>
      <ul className="os-links">
        <li>
          <Link to={details}>{t('setup.details')}</Link>
        </li>
        {features.services && (
          <li>
            <Link to={`${details}?tab=services`}>{t('setup.services')}</Link>
          </li>
        )}
        {features.settings && (
          <li>
            <Link to={`${details}?tab=settings`}>{t('setup.settings')}</Link>
          </li>
        )}
      </ul>
    </>
  );
};

export default SetupView;
