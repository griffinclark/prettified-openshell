import {
  MAX_OBJECT_NAME,
  MAX_ROUTABLE_NAME,
  nameError,
  readAnnotations,
  readEnvironment,
  readLabels,
} from '../metadataRules';

// The gateway's own rules: crates/openshell-server/src/grpc/validation.rs at
// v0.1.13. Whatever it takes is taken here, and what it refuses is said
// before the request is sent.

const row = (key: string, value = '') => ({ key, value });

describe('nameError', () => {
  it.each(['', 'a', 'claude-harness', '2fast', 'a'.repeat(253)])(
    'takes %p',
    (name) => {
      expect(nameError(name, MAX_OBJECT_NAME)).toBeUndefined();
    },
  );

  it.each([
    ['Claude', /lowercase letters, digits and hyphens/],
    ['my template', /lowercase letters, digits and hyphens/],
    ['a_b', /lowercase letters, digits and hyphens/],
    ['-a', /start and end with a letter or digit/],
    ['a-', /start and end with a letter or digit/],
    ['a--b', /one hyphen at a time/],
  ])('refuses %p and says why', (name, reason) => {
    expect(nameError(name, MAX_OBJECT_NAME)).toMatch(reason);
  });

  it('says how much too long a name is', () => {
    expect(nameError('a'.repeat(21), MAX_ROUTABLE_NAME)).toBe(
      'Use at most 19 characters; this name has 21.',
    );
  });
});

describe('readEnvironment', () => {
  it('reads the rows, keeping values as typed', () => {
    expect(
      readEnvironment([
        row('HARNESS', 'claude'),
        row('_A1', ' x=y, z '),
        row(''),
      ]),
    ).toEqual({ record: { HARNESS: 'claude', _A1: ' x=y, z ' } });
  });

  it.each([
    ['1ST', /"1ST".*letters, digits and underscores/],
    ['MY-VAR', /"MY-VAR".*letters, digits and underscores/],
    ['OPENSHELL_X', /OPENSHELL_.*reserved/],
  ])('refuses the name %p', (key, reason) => {
    expect(readEnvironment([row(key, 'v')]).error).toMatch(reason);
  });

  it('refuses a value of more than one line', () => {
    expect(readEnvironment([row('CERT', 'a\nb')]).error).toMatch(
      /CERT.*one line/,
    );
  });

  it('refuses a name given twice', () => {
    expect(readEnvironment([row('A', '1'), row('A', '2')]).error).toMatch(
      /more than once/,
    );
  });
});

describe('readLabels', () => {
  it('takes prefixed keys and empty values, and trims', () => {
    expect(
      readLabels([
        row('team', ' ml '),
        row('example.com/kind', 'agent_1.2-x'),
        row('gpu'),
      ]),
    ).toEqual({
      record: { team: 'ml', 'example.com/kind': 'agent_1.2-x', gpu: '' },
    });
  });

  it.each([
    [row('my team', 'ml'), /"my team"/],
    [row('-team', 'ml'), /"-team"/],
    [row('team/', 'ml'), /"team\/"/],
    [row('/team', 'ml'), /"\/team"/],
    [row('Example.com/team', 'ml'), /lowercase/],
    [row('a'.repeat(64), 'ml'), /63/],
    [row('team', 'machine learning'), /"machine learning"/],
    [row('team', 'ml-'), /"ml-"/],
    [row('team', 'a'.repeat(64)), /63/],
  ])('refuses %p and says why', (label, reason) => {
    expect(readLabels([label]).error).toMatch(reason);
  });
});

describe('readAnnotations', () => {
  it('takes any text as a value', () => {
    expect(readAnnotations([row('owner', 'ML team, eu=west\nsecond')])).toEqual(
      { record: { owner: 'ML team, eu=west\nsecond' } },
    );
  });

  it.each([
    [row('my owner', 'x'), /"my owner"/],
    [row('internal.openshell.ai/driver', 'x'), /reserved/],
    [row('owner', 'a'.repeat(8193)), /8,192/],
  ])('refuses %p and says why', (annotation, reason) => {
    expect(readAnnotations([annotation]).error).toMatch(reason);
  });
});
