import { useGatewayCompatibility } from '../api/gateway';
import type { ApiError } from '../api/client';
import { useI18n } from '../i18n';

// What the indicator can say about the gateway.
//   healthy     — the gateway answered its health check with "healthy"
//   notHealthy  — it answered with anything else
//   unreachable — the BFF could not reach it
//   unknown     — the answer could not be read: the BFF itself did not answer,
//                 or it reported no health
export type GatewayHealthState =
  'healthy' | 'notHealthy' | 'unreachable' | 'unknown';

// The part of the health query the indicator reads.
type GatewayHealthQuery = {
  data?: { healthy?: boolean };
  isError: boolean;
  error: unknown;
};

// The statuses a BFF answers with when the gateway behind it did not answer.
const UNREACHABLE_STATUSES = [502, 503, 504];

// Reads the gateway's health from the health query, or undefined while there
// is nothing to say yet.
//
// A failed request is judged before the data. React Query keeps the last
// answer when a refresh fails, and that answer is from before the failure: a
// gateway that has stopped answering must not go on being shown as healthy.
export const gatewayHealthStateOf = (
  query: GatewayHealthQuery,
): GatewayHealthState | undefined => {
  if (query.isError) {
    const status = (query.error as Partial<ApiError> | null)?.status;
    return status !== undefined && UNREACHABLE_STATUSES.includes(status)
      ? 'unreachable'
      : 'unknown';
  }
  if (!query.data) {
    return undefined;
  }
  if (query.data.healthy === undefined) {
    return 'unknown';
  }
  return query.data.healthy ? 'healthy' : 'notHealthy';
};

// Whether the gateway is healthy, for every signed-in user. It is what the
// upstream TUI shows in its title bar.
//
// The health comes from GET /gateway/compatibility, which the BFF answers
// from the gateway's health check for anyone; the Gateway page shows the same
// to platform admins from a call the gateway refuses to everyone else.
//
// The words sit in a status region that is in the page from the start, so a
// change is announced to a screen reader when it happens. AppLayout mounts it
// under the navigation, where it stays mounted, so that is once per change,
// not once per route.
const GatewayStatusIndicator: React.FC = () => {
  const { t } = useI18n('common');
  const state = gatewayHealthStateOf(useGatewayCompatibility());

  return (
    <span
      role="status"
      className="os-health"
      data-testid="gateway-status-region"
    >
      {state && (
        <span data-testid="gateway-status-indicator" data-state={state}>
          {t(`gatewayHealth.${state}`)}
        </span>
      )}
    </span>
  );
};

export default GatewayStatusIndicator;
