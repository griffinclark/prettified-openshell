import { Link } from 'react-router-dom';

import { useEffectiveSandboxPolicy } from '../api/policy';
import {
  PROVIDER_RULE_PREFIX,
  isProviderRuleName,
} from '../components/PolicyRuleEditor/utils';
import { useI18n } from '../i18n';
import type { Sandbox } from '../types';
import { sandboxPath } from '../utils/workspaceNames';
import { Icon } from './icons';
import { grantsOf, programsOf } from './request';

// What the agent can reach, and whose credentials it can use.
const AccessView: React.FC<{ workspace: string; sandbox: Sandbox }> = ({
  workspace,
  sandbox,
}) => {
  const { t } = useI18n('agents');
  const { name } = sandbox.metadata;
  const policy = useEffectiveSandboxPolicy(workspace, name);
  const details = `${sandboxPath(workspace, name)}/details`;
  const connections = sandbox.spec.providers ?? [];

  const reach = Object.entries(
    policy.data?.policy?.networkPolicies ?? {},
  ).flatMap(([key, rule]) =>
    grantsOf(rule).map((grant, index) => ({
      id: `${key} ${index}`,
      grant,
      programs: programsOf(rule),
      connection: isProviderRuleName(key)
        ? key.slice(PROVIDER_RULE_PREFIX.length)
        : undefined,
    })),
  );

  return (
    <>
      <div className="os-title-row">
        <h2>{t('access.canReach')}</h2>
        <Link to={`${details}?tab=policy`}>{t('access.editRules')}</Link>
      </div>
      {policy.data?.policySource === 'GLOBAL' && (
        <p className="os-note">{t('access.global')}</p>
      )}
      {policy.isError && !policy.data && (
        <p className="os-note os-bad" role="alert">
          {t('access.failed', { message: (policy.error as Error).message })}
        </p>
      )}
      <div className="os-group">
        {reach.map(({ id, grant, programs, connection }) => (
          <div className="os-group-row" key={id}>
            <Icon name="globe" />
            <span className="os-site">
              {grant.host}
              {grant.ports.some((port) => port !== 443) &&
                `:${grant.ports.join(', ')}`}
            </span>
            <span
              className="os-end os-mute"
              title={grant.calls?.join('\n') ?? grant.except?.join('\n')}
            >
              {[
                t(`access.kind.${grant.kind}`, { count: grant.calls?.length }),
                connection && t('access.fromConnection', { name: connection }),
                programs.length > 0
                  ? t('access.programs', { programs: programs.join(', ') })
                  : t('access.everyProgram'),
              ]
                .filter(Boolean)
                .join(' ')}
            </span>
          </div>
        ))}
        {policy.data && reach.length === 0 && (
          <div className="os-group-row os-mute">{t('access.nothing')}</div>
        )}
      </div>
      <div className="os-title-row">
        <h2>{t('access.connections')}</h2>
        <Link to={`${details}?tab=providers`}>
          {t('access.manageConnections')}
        </Link>
      </div>
      <div className="os-group">
        {connections.map((connection) => (
          <div className="os-group-row" key={connection}>
            <Icon name="link" />
            <span>{connection}</span>
          </div>
        ))}
        {connections.length === 0 && (
          <div className="os-group-row os-mute">
            {t('access.noConnections')}
          </div>
        )}
      </div>
      <p className="os-pad">
        <Link to={`${details}?tab=proposals`}>{t('access.history')}</Link>
      </p>
    </>
  );
};

export default AccessView;
