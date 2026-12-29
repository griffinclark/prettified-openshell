import { validationIssueSummary } from '../components/SandboxDraftsTab/utils';
import type {
  L7DenyRule,
  NetworkEndpoint,
  NetworkPolicyRule,
  PolicyChunk,
} from '../types';

// The sentence the supervisor writes for a rule it drafts from a blocked
// connection. The API does not say who wrote a request. The rule's name does
// not either: the gateway can take up an agent's rule with this sentence.
// The same rule as drafted in backend/pkg/live/request.go.
const DRAFTED =
  /^Allow .+ to connect to \S+:\d+( \([^)]*\))?( with L7 inspection\. Allowed paths: .*)?\.$/;

export const isDrafted = (chunk: PolicyChunk): boolean =>
  DRAFTED.test(chunk.rationale ?? '');

// A text from inside a sandbox, made safe to stand beside the app's own
// words: one line, no characters that hide or reorder text, and no quotation
// mark that would end the quotation it is shown in.
export const plain = (text: string): string =>
  text
    .replace(/\s+/g, ' ')
    .replace(/["“”„‟«»]/g, "'")
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}]/gu, '')
    .trim();

// Why the agent asks, in its own words.
export const reasonOf = (chunk: PolicyChunk): string | undefined =>
  isDrafted(chunk) ? undefined : plain(chunk.rationale ?? '') || undefined;

// What waits for an answer. What the agent wrote comes first: the agent is held
// up by it, and a drafted request may be about something nobody misses.
export const waiting = (chunks: PolicyChunk[]): PolicyChunk[] =>
  chunks
    .filter((chunk) => chunk.status === 'pending')
    .sort(
      (a, b) =>
        Number(isDrafted(a)) - Number(isDrafted(b)) ||
        a.createdAtMs - b.createdAtMs,
    );

export const programName = (path?: string): string | undefined =>
  plain(path?.split('/').pop() ?? '') || undefined;

// The programs a rule is for, by their whole paths: a program elsewhere can
// have the same name. None means any program, which is also what to say of a
// rule that names none: the gateway may or may not match it.
export const programsOf = (rule?: NetworkPolicyRule): string[] => {
  const paths = (rule?.binaries ?? []).flatMap(({ path }) =>
    path ? plain(path) : [],
  );
  return paths.some((path) => /^\/?\*\*$/.test(path)) ? [] : paths;
};

// What a rule lets through to one site.
export type Grant = {
  host: string;
  ports: number[];
  // any: everything. read and write: the gateway's presets. calls: only the
  // listed ones.
  kind: 'any' | 'read' | 'write' | 'calls';
  calls?: string[];
  // Calls that are refused even so.
  except?: string[];
};

const callText = (call: L7DenyRule, host: string): string =>
  plain(
    [
      call.method ?? call.command,
      call.operationType,
      call.operationName,
      ...(call.fields ?? []),
      `${host}${call.path ?? '/**'}`,
    ]
      .filter(Boolean)
      .join(' '),
  );

// Without a protocol the gateway looks at the connection only, and without
// enforcement it logs what breaks a limit and lets it through.
const isLimited = ({ protocol, enforcement }: NetworkEndpoint): boolean =>
  !!protocol &&
  protocol !== 'tcp' &&
  enforcement === 'NETWORK_ENFORCEMENT_MODE_ENFORCE';

const kindOf = (endpoint: NetworkEndpoint): Grant['kind'] => {
  if (!isLimited(endpoint)) {
    return 'any';
  }
  if (endpoint.access === 'NETWORK_ACCESS_PRESET_READ_ONLY') {
    return 'read';
  }
  if (endpoint.access === 'NETWORK_ACCESS_PRESET_READ_WRITE') {
    // Only for REST does the preset leave something out: DELETE.
    return endpoint.protocol === 'rest' ? 'write' : 'any';
  }
  return endpoint.rules?.length ? 'calls' : 'any';
};

export const grantsOf = (rule?: NetworkPolicyRule): Grant[] =>
  (rule?.endpoints ?? []).map((endpoint) => {
    const host = plain(endpoint.host || (endpoint.allowedIps ?? []).join(', '));
    const kind = kindOf(endpoint);
    const except = isLimited(endpoint)
      ? (endpoint.denyRules ?? []).map((rule) => callText(rule, host))
      : [];
    return {
      host,
      ports: endpoint.ports?.length ? endpoint.ports : [endpoint.port ?? 443],
      kind,
      ...(kind === 'calls' && {
        calls: (endpoint.rules ?? []).map((rule) =>
          callText(rule.allow ?? {}, host),
        ),
      }),
      ...(except.length > 0 && { except }),
    };
  });

// What the gateway found worth a closer look before allowing a request.
export const concerns = (chunk: PolicyChunk): string[] => {
  const verdict = (chunk.validationResult ?? '').trim();
  return [
    chunk.securityNotes,
    verdict && verdict !== 'prover: no new findings'
      ? validationIssueSummary(verdict)
      : undefined,
    chunk.applicationError,
  ].flatMap((text) => plain(text ?? '') || []);
};
