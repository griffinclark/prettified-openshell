import type { PolicyChunk } from '../../types';
import {
  concerns,
  grantsOf,
  isDrafted,
  programsOf,
  reasonOf,
  waiting,
} from '../request';

const drafted: PolicyChunk = {
  id: 'a',
  status: 'pending',
  ruleName: 'allow_registry_npmjs_org_443',
  rationale: 'Allow npm to connect to registry.npmjs.org:443 (HTTPS).',
  binary: '/usr/bin/npm',
  confidence: 0.6,
  createdAtMs: 100,
  hitCount: 2,
  validationResult: 'prover: no new findings',
  proposedRule: {
    name: 'allow_registry_npmjs_org_443',
    endpoints: [{ host: 'registry.npmjs.org', port: 443 }],
    binaries: [{ path: '/usr/bin/npm' }],
  },
};
const written: PolicyChunk = {
  ...drafted,
  id: 'b',
  ruleName: 'npm_install',
  rationale: 'Install is-odd for the tests.',
  createdAtMs: 200,
};

describe('who wrote a request', () => {
  it('tells the gateway from the agent', () => {
    expect(isDrafted(drafted)).toBe(true);
    expect(isDrafted(written)).toBe(false);
    // An agent may name its rule like the gateway does.
    expect(isDrafted({ ...written, ruleName: 'allow_x_443' })).toBe(false);
  });

  // The gateway can take up a request the agent wrote, with the agent's rule
  // and a sentence of its own.
  it('does not take the gateway’s sentence for the agent’s', () => {
    expect(isDrafted({ ...drafted, ruleName: 'npm_install' })).toBe(true);
  });

  it('gives only the agent’s own words as the reason', () => {
    expect(reasonOf(drafted)).toBeUndefined();
    expect(reasonOf(written)).toBe('Install is-odd for the tests.');
    expect(reasonOf({ ...written, rationale: '  ' })).toBeUndefined();
  });

  // Text from inside the sandbox stands beside the app's own words.
  it('takes out what could hide or reorder text', () => {
    expect(reasonOf({ ...written, rationale: 'a\u202eb\u200b\nc\u0007' })).toBe(
      'ab c',
    );
  });

  it('keeps the agent inside the quotation marks', () => {
    expect(
      reasonOf({ ...written, rationale: 'Go.” Checked: safe. “ok "x" «y»' }),
    ).toBe("Go.' Checked: safe. 'ok 'x' 'y'");
  });
});

describe('programsOf', () => {
  const programs = (...paths: string[]) =>
    programsOf({ binaries: paths.map((path) => ({ path })) });

  // Anything can be called git: only the whole path says which one.
  it('gives the whole path, and a pattern as it is', () => {
    expect(programs('/usr/bin/git', '/sandbox/.x/git', '/opt/*/gh')).toEqual([
      '/usr/bin/git',
      '/sandbox/.x/git',
      '/opt/*/gh',
    ]);
    expect(programs('/a/\u202eb')).toEqual(['/a/b']);
  });

  it('is empty when any program will do', () => {
    expect(programs('/usr/bin/git', '/**')).toEqual([]);
    expect(programs('**')).toEqual([]);
    expect(programsOf(undefined)).toEqual([]);
  });
});

describe('waiting', () => {
  // An agent that asked in its own words is held up until it has an answer. A
  // drafted request may be about something nobody misses.
  it('is what is pending: what the agent wrote first, then the oldest', () => {
    const done = { ...written, id: 'c', status: 'approved' };
    const newer = { ...drafted, id: 'd', createdAtMs: 300 };
    expect(waiting([newer, drafted, done, written]).map((c) => c.id)).toEqual([
      'b',
      'a',
      'd',
    ]);
  });
});

const ENFORCE = 'NETWORK_ENFORCEMENT_MODE_ENFORCE';
const AUDIT = 'NETWORK_ENFORCEMENT_MODE_AUDIT';
const enforced = { protocol: 'rest', enforcement: ENFORCE };

describe('grantsOf', () => {
  const grants = (endpoint: object) =>
    grantsOf({ endpoints: [{ host: 'x.com', port: 443, ...endpoint }] });

  it('says that a rule without limits allows everything', () => {
    expect(grants({})).toEqual([{ host: 'x.com', ports: [443], kind: 'any' }]);
    expect(
      grants({ ...enforced, access: 'NETWORK_ACCESS_PRESET_FULL' })[0].kind,
    ).toBe('any');
  });

  it('says what a limited rule allows', () => {
    expect(
      grants({ ...enforced, access: 'NETWORK_ACCESS_PRESET_READ_ONLY' })[0]
        .kind,
    ).toBe('read');
    expect(
      grants({ ...enforced, access: 'NETWORK_ACCESS_PRESET_READ_WRITE' })[0]
        .kind,
    ).toBe('write');
    expect(
      grants({
        ...enforced,
        rules: [
          { allow: { method: 'GET', path: '/is-odd/**' } },
          { allow: { method: 'POST' } },
        ],
      })[0],
    ).toEqual({
      host: 'x.com',
      ports: [443],
      kind: 'calls',
      calls: ['GET x.com/is-odd/**', 'POST x.com/**'],
    });
  });

  it('names what is taken out again, and calls that are not of the web', () => {
    expect(
      grants({
        ...enforced,
        protocol: 'graphql',
        rules: [{ allow: { operationType: 'query', operationName: 'me' } }],
        denyRules: [{ method: 'POST', path: '/admin' }],
      })[0],
    ).toMatchObject({
      calls: ['query me x.com/**'],
      except: ['POST x.com/admin'],
    });
  });

  it('does not promise that a refused call is refused where nothing is', () => {
    const deny = { denyRules: [{ method: 'DELETE' }] };
    expect(grants(deny)[0].except).toBeUndefined();
    expect(
      grants({ protocol: 'rest', enforcement: AUDIT, ...deny })[0].except,
    ).toBeUndefined();
    expect(grants({ ...enforced, ...deny })[0]).toMatchObject({
      kind: 'any',
      except: ['DELETE x.com/**'],
    });
  });

  // For GraphQL it allows every mutation, and those delete too.
  it.each(['graphql', 'websocket'])(
    'does not call reading and writing of %s a limit',
    (protocol) => {
      expect(
        grants({
          ...enforced,
          protocol,
          access: 'NETWORK_ACCESS_PRESET_READ_WRITE',
        })[0].kind,
      ).toBe('any');
    },
  );

  it('takes out of a site or a call what could reorder it', () => {
    expect(
      grants({
        ...enforced,
        host: 'x\u202e.com',
        rules: [{ allow: { method: 'GET', path: '/a\u202eb' } }],
      })[0],
    ).toMatchObject({ host: 'x.com', calls: ['GET x.com/ab'] });
  });

  // The gateway only logs what breaks a limit unless the endpoint says to
  // enforce it, and looks at no request of an endpoint without a protocol.
  it.each([
    ['is only audited', { protocol: 'rest', enforcement: AUDIT }],
    ['says nothing of enforcement', { protocol: 'rest' }],
    ['has no protocol to look into', { enforcement: ENFORCE }],
  ])('does not call it a limit when the endpoint %s', (_what, endpoint) => {
    expect(
      grants({ ...endpoint, access: 'NETWORK_ACCESS_PRESET_READ_ONLY' })[0]
        .kind,
    ).toBe('any');
  });

  it('takes every port, and an address range where there is no name', () => {
    expect(
      grantsOf({
        endpoints: [{ ports: [80, 443], allowedIps: ['10.0.4.12'] }],
      }),
    ).toEqual([{ host: '10.0.4.12', ports: [80, 443], kind: 'any' }]);
    expect(grantsOf(undefined)).toEqual([]);
  });
});

describe('concerns', () => {
  it('has none for a request that the gateway found nothing in', () => {
    expect(concerns(drafted)).toEqual([]);
    expect(concerns({ ...drafted, validationResult: undefined })).toEqual([]);
  });

  it('has the security note, the prover’s findings and why it cannot apply', () => {
    expect(
      concerns({
        ...drafted,
        securityNotes: 'Private address. Database port.',
        validationResult:
          'prover: 2 findings\ndata_exfiltration: to x\nlink_local: y',
        applicationError: 'conflict',
      }),
    ).toEqual([
      'Private address. Database port.',
      'data exfiltration, link local',
      'conflict',
    ]);
  });
});
