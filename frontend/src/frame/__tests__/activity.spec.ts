import type { LogLine, PolicyChunk } from '../../types';
import { activityOf } from '../activity';

const line = (timestampMs: number, message: string, over = {}): LogLine => ({
  timestampMs,
  message,
  level: 'OCSF',
  source: 'sandbox',
  ...over,
});

describe('activityOf', () => {
  it('counts what happened in a row to one site as one line, newest first', () => {
    const got = activityOf(
      [
        line(
          1,
          'NET:OPEN [INFO] ALLOWED /usr/bin/node(4) -> api.x.com:443 [policy:x engine:opa]',
        ),
        line(
          2,
          'HTTP:GET [INFO] ALLOWED node(4) -> GET https://api.x.com/v1?k=1 [policy:x]',
        ),
        line(
          3,
          'NET:OPEN [MED] DENIED /usr/bin/npm(94) -> registry.npmjs.org:443 [policy:- engine:opa]',
        ),
        line(
          4,
          'NET:OPEN [MED] DENIED /usr/bin/npm(95) -> registry.npmjs.org:443 [policy:- engine:opa]',
        ),
      ],
      [],
    );
    expect(got).toEqual([
      {
        kind: 'blocked',
        host: 'registry.npmjs.org',
        program: 'npm',
        count: 2,
        timeMs: 4,
      },
      {
        kind: 'reached',
        host: 'api.x.com',
        program: 'node',
        count: 2,
        timeMs: 2,
      },
    ]);
  });

  it('reads a program whose path has a space', () => {
    const [got] = activityOf(
      [
        line(
          1,
          'NET:OPEN [INFO] ALLOWED /opt/my tool(4) -> x.com:443 [policy:x]',
        ),
      ],
      [],
    );
    expect(got).toMatchObject({ host: 'x.com', program: 'my tool' });
  });

  // A program can be called anything, an arrow and an address included.
  it('does not let a program’s name say where it went', () => {
    const [got] = activityOf(
      [
        line(
          1,
          'NET:OPEN [INFO] ALLOWED /tmp/git(1) -> github.com:443 [x(55) -> evil.example:443 [policy:x]',
        ),
      ],
      [],
    );
    expect(got.host).toContain('evil.example');
    expect(got.host).not.toBe('github.com');
    expect(got.program).toBeUndefined();
  });

  it('reads a refusal that names no program', () => {
    expect(
      activityOf(
        [line(5, 'NET:REFUSE [MED] DENIED models.x.ai [reason:policy_dns]')],
        [],
      ),
    ).toEqual([
      {
        kind: 'blocked',
        host: 'models.x.ai',
        program: undefined,
        count: 1,
        timeMs: 5,
      },
    ]);
  });

  // As one blocked connection is logged: first its name, which gets a made-up
  // address, then the connection to it.
  const blocked = (timeMs: number, host: string) => [
    line(
      timeMs,
      `NET:REFUSE [MED] DENIED ${host} [reason:policy_dns_ineligible]`,
    ),
    line(
      timeMs,
      `CONFIG:OBSERVATION [INFO] Policy DNS staged unapproved name ${host} synthetic=198.18.0.3 for TCP policy review`,
    ),
    line(
      timeMs + 200,
      `NET:OPEN [MED] DENIED /usr/bin/opencode(73) -> ${host}:443 [policy:- engine:opa]`,
    ),
  ];

  it('makes one line of an agent that keeps trying a few sites', () => {
    const got = activityOf(
      [
        ...blocked(1_000, 'a.com'),
        ...blocked(2_000, 'b.com'),
        ...blocked(3_000, 'a.com'),
        ...blocked(4_000, 'b.com'),
      ],
      [],
    );
    expect(
      got.map(({ host, program, count }) => [host, program, count]),
    ).toEqual([
      ['b.com', 'opencode', 2],
      ['a.com', 'opencode', 2],
    ]);
  });

  it('starts a new line after a quiet while', () => {
    const got = activityOf(
      [...blocked(1_000, 'a.com'), ...blocked(3_600_000, 'a.com')],
      [],
    );
    expect(got.map(({ count }) => count)).toEqual([1, 1]);
  });

  it('names the site behind a made-up address', () => {
    const got = activityOf(
      [
        ...blocked(1_000, 'a.com'),
        line(
          9_000,
          'NET:OPEN [MED] DENIED /usr/bin/opencode(73) -> 198.18.0.3:443 [reason:transparent_tcp_mapping_denied]',
        ),
      ],
      [],
    );
    expect(got).toEqual([
      expect.objectContaining({ host: 'a.com', count: 2, timeMs: 9_000 }),
    ]);
  });

  it('leaves out everything else a log holds', () => {
    expect(
      activityOf(
        [
          line(1, 'NET:OPEN [INFO] openshell.svc:8080'),
          line(2, 'SSH:OPEN [INFO] ALLOWED'),
          line(3, 'CONFIG:LOADED [INFO] ok'),
          line(4, 'NET:OPEN [MED] DENIED a(1) -> b:1', { level: 'INFO' }),
          line(5, 'NET:OPEN [MED] DENIED a(1) -> b:1', { source: 'gateway' }),
        ],
        [],
      ),
    ).toEqual([]);
  });

  it('leaves out a draft that the agent’s own request took the place of', () => {
    expect(
      activityOf(
        [],
        [
          {
            id: 'c',
            status: 'rejected',
            rejectionReason: 'superseded by chunk 1f2e',
            confidence: 1,
            hitCount: 1,
            createdAtMs: 1,
            decidedAtMs: 2,
          },
        ],
      ),
    ).toEqual([]);
  });

  it('puts the decisions between, and starts a new line after each', () => {
    const chunk = (over: object): PolicyChunk =>
      ({
        id: 'c',
        status: 'approved',
        binary: '/usr/bin/npm',
        proposedRule: { endpoints: [{ host: 'b.com', port: 443 }] },
        createdAtMs: 1,
        confidence: 1,
        hitCount: 1,
        ...over,
      }) as PolicyChunk;
    const got = activityOf(
      [
        line(10, 'NET:OPEN [MED] DENIED npm(1) -> b.com:443 [x]'),
        line(30, 'NET:OPEN [INFO] ALLOWED npm(1) -> b.com:443 [x]'),
      ],
      [
        chunk({ decidedAtMs: 20 }),
        chunk({ id: 'd', status: 'rejected', decidedAtMs: 25 }),
        chunk({ id: 'e', status: 'pending' }),
      ],
    );
    expect(got.map((item) => [item.kind, item.timeMs])).toEqual([
      ['reached', 30],
      ['denied', 25],
      ['allowed', 20],
      ['blocked', 10],
    ]);
    expect(got[2].chunkId).toBe('c');
  });
});
