import type { LogLine, PolicyChunk } from '../types';
import { grantsOf, plain, programName } from './request';

// Something that happened between an agent and the outside, or a decision
// about it.
export type Activity = {
  kind: 'reached' | 'blocked' | 'allowed' | 'denied';
  host: string;
  program?: string;
  // How many times.
  count: number;
  // When it last happened.
  timeMs: number;
  // The request that was decided.
  chunkId?: string;
};

// A decision as the sandbox logs it (openshell-ocsf format/shorthand.rs):
//   NET:OPEN [MED] DENIED /usr/bin/npm(94) -> registry.npmjs.org:443 [...]
//   HTTP:GET [INFO] ALLOWED curl(88) -> GET https://api.example.com/v1 [...]
//   NET:REFUSE [MED] DENIED models.example.com [...]
const DECISION =
  /^(?:NET|HTTP):\S+ \[\w+\] (ALLOWED|DENIED) (?:(.+)\(\d+\) -> )?(?:[A-Z]+ )?(\S+)/;
// What stands between the program and where it went. A program can have a name
// that looks like it; then nothing says which of them is the real one.
const ARROW = /\(\d+\) -> /g;
const UNCLEAR_MAX = 120;

// A name nothing allows gets an address that leads nowhere, so that the
// connection to it can be put to the policy. Seen once that is over, the
// address is all the log has.
const MADE_UP = /staged unapproved name (\S+) synthetic=(\S+)/;

// What an agent keeps doing is one entry until it stops for this long.
const QUIET_MS = 5 * 60_000;

const hostOf = (target: string): string => {
  const [authority] = target.replace(/^\w+:\/\//, '').split(/[/?]/);
  return authority.replace(/:\d+$/, '');
};

const fromLogs = (lines: LogLine[]): Activity[] => {
  const names = new Map<string, string>();
  return lines.flatMap((line) => {
    if (line.source !== 'sandbox' || line.level !== 'OCSF') {
      return [];
    }
    const madeUp = MADE_UP.exec(line.message);
    if (madeUp) {
      names.set(madeUp[2], madeUp[1]);
      return [];
    }
    const decision = DECISION.exec(line.message);
    if (!decision || decision[3].startsWith('[')) {
      return [];
    }
    const isUnclear = (line.message.match(ARROW) ?? []).length > 1;
    const host = isUnclear
      ? plain(line.message.split(` ${decision[1]} `)[1]).slice(0, UNCLEAR_MAX)
      : hostOf(decision[3]);
    return [
      {
        kind: decision[1] === 'ALLOWED' ? 'reached' : 'blocked',
        host: names.get(host) ?? host,
        program: isUnclear ? undefined : programName(decision[2]),
        count: 1,
        timeMs: line.timestampMs,
      },
    ];
  });
};

// The gateway turns down its own draft when the agent asks for the same site
// itself. Nobody decided that, and the agent's request tells the story.
const isSuperseded = ({ status, rejectionReason }: PolicyChunk) =>
  status === 'rejected' && !!rejectionReason?.startsWith('superseded by chunk');

const fromDecision = (chunk: PolicyChunk): Activity[] =>
  chunk.decidedAtMs && chunk.status !== 'pending' && !isSuperseded(chunk)
    ? [
        {
          kind: chunk.status === 'approved' ? 'allowed' : 'denied',
          host: grantsOf(chunk.proposedRule)[0]?.host || chunk.ruleName || '',
          program: programName(chunk.binary),
          count: 1,
          timeMs: chunk.decidedAtMs,
          chunkId: chunk.id,
        },
      ]
    : [];

// What the agent did and what was decided about it, newest first. What it
// did several times is one entry, which a decision ends.
export const activityOf = (
  lines: LogLine[],
  chunks: PolicyChunk[],
): Activity[] => {
  const all = [...fromLogs(lines), ...chunks.flatMap(fromDecision)].sort(
    (a, b) => a.timeMs - b.timeMs,
  );
  const items: Activity[] = [];
  let open: Activity[] = [];
  for (const item of all) {
    if (item.chunkId) {
      items.push(item);
      open = [];
      continue;
    }
    const known = open.find(
      (one) =>
        one.kind === item.kind &&
        one.host === item.host &&
        (!one.program || !item.program || one.program === item.program) &&
        item.timeMs - one.timeMs < QUIET_MS,
    );
    if (known) {
      // A line without a program is the lookup of a name, which the
      // connection that counts comes after.
      known.count += known.program && item.program ? 1 : 0;
      known.program ??= item.program;
      known.timeMs = item.timeMs;
    } else {
      items.push(item);
      open.push(item);
    }
  }
  return items.sort((a, b) => b.timeMs - a.timeMs);
};
