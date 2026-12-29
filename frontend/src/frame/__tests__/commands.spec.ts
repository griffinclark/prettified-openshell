import { agentCommands, isTypeable } from '../commands';

describe('agentCommands', () => {
  it('names the workspace only when it is not the CLI’s own default', () => {
    expect(agentCommands('default', 'fix-login')).toEqual({
      logs: 'openshell logs fix-login --tail',
      join: 'openshell sandbox connect fix-login',
      requests: 'openshell rule get fix-login --status pending',
    });
    expect(agentCommands('team', 'fix-login').logs).toBe(
      'openshell logs fix-login --tail --workspace team',
    );
  });
});

// Typed text goes to a shell with the user's own rights. A line break would
// run it, and an escape could do more.
describe('isTypeable', () => {
  it.each(['openshell logs a --tail', 'ls ~/x_y/*.ts'])('takes %s', (text) =>
    expect(isTypeable(text)).toBe(true),
  );
  it.each(['ls\nrm x', 'ls\r', '\u001b[A', '\u0003', '\u009b', 'a\u202eb', ''])(
    'refuses %j',
    (text) => expect(isTypeable(text)).toBe(false),
  );
});
