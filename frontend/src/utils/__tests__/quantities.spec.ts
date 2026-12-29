import {
  CPU_UNITS,
  DURATION_UNITS,
  MEMORY_UNITS,
  countError,
  cpuError,
  memoryError,
  splitQuantity,
  stepQuantity,
  toQuantity,
  type Unit,
} from '../quantities';

const unit = (units: Unit[], suffix: string): Unit => {
  const found = units.find((candidate) => candidate.suffix === suffix);
  if (!found) {
    throw new Error(`no unit "${suffix}"`);
  }
  return found;
};
const cores = unit(CPU_UNITS, '');
const millicores = unit(CPU_UNITS, 'm');
const gib = unit(MEMORY_UNITS, 'Gi');
const mib = unit(MEMORY_UNITS, 'Mi');
const seconds = unit(DURATION_UNITS, 's');

describe('toQuantity', () => {
  it('gives a bare number the unit that is shown', () => {
    expect(toQuantity('4', gib, MEMORY_UNITS)).toBe('4Gi');
    expect(toQuantity('2', cores, CPU_UNITS)).toBe('2');
    expect(toQuantity('30', seconds, DURATION_UNITS)).toBe('30s');
  });

  it.each([
    ['500m', '500m', CPU_UNITS, cores],
    ['2 cores', '2', CPU_UNITS, millicores],
    ['512Mi', '512Mi', MEMORY_UNITS, gib],
    ['512 MiB', '512Mi', MEMORY_UNITS, gib],
    ['8gb', '8G', MEMORY_UNITS, gib],
    ['64ki', '64Ki', MEMORY_UNITS, gib],
    ['1024 bytes', '1024', MEMORY_UNITS, gib],
    ['5 min', '5m', DURATION_UNITS, seconds],
    ['1hour', '1h', DURATION_UNITS, seconds],
  ])('reads %p as %p', (text, expected, units, shown) => {
    expect(toQuantity(text, shown, units)).toBe(expected);
  });

  it('keeps what it cannot read as it was typed', () => {
    expect(toQuantity('lots', gib, MEMORY_UNITS)).toBe('lots');
    expect(toQuantity('5d', seconds, DURATION_UNITS)).toBe('5d');
    expect(toQuantity('-1', cores, CPU_UNITS)).toBe('-1');
  });

  it('is empty for an empty field, whatever the unit', () => {
    expect(toQuantity('  ', gib, MEMORY_UNITS)).toBe('');
  });
});

describe('splitQuantity', () => {
  it('splits a value into its amount and unit', () => {
    expect(splitQuantity('4Gi', MEMORY_UNITS)).toEqual({
      amount: '4',
      unit: gib,
    });
    expect(splitQuantity('500m', CPU_UNITS)).toEqual({
      amount: '500',
      unit: millicores,
    });
    expect(splitQuantity('0.5', CPU_UNITS)).toEqual({
      amount: '0.5',
      unit: cores,
    });
    expect(splitQuantity('1024', MEMORY_UNITS).unit?.label).toBe('bytes');
  });

  it('names no unit for text that is not a quantity', () => {
    expect(splitQuantity('lots', MEMORY_UNITS)).toEqual({ amount: 'lots' });
    expect(splitQuantity('30', DURATION_UNITS)).toEqual({ amount: '30' });
  });
});

describe('stepQuantity', () => {
  it.each([
    ['', cores, 1, '1'],
    ['1', cores, 1, '2'],
    ['2.5', cores, 1, '3'],
    ['2.5', cores, -1, '2'],
    ['1', cores, -1, '0.5'],
    ['0.5', cores, 1, '1'],
    ['0.5', cores, -1, ''],
    ['', millicores, 1, '250'],
    ['600', millicores, 1, '750'],
    ['600', millicores, -1, '500'],
    ['250', millicores, -1, ''],
    ['', gib, 1, '1'],
    ['4', gib, -1, '3'],
    ['1', gib, -1, ''],
    ['', mib, 1, '256'],
    ['1000', mib, 1, '1024'],
    ['', seconds, 1, '5'],
    ['', seconds, -1, ''],
    // Text that is not a number starts again from the first step.
    ['lots', gib, 1, '1'],
  ] as const)('steps %p by the unit', (amount, of, direction, expected) => {
    expect(stepQuantity(amount, of, direction)).toBe(expected);
  });
});

describe('cpuError', () => {
  it.each(['', '2', '0.5', '2.5', '500m', '.5'])('takes %p', (value) => {
    expect(cpuError(value)).toBeUndefined();
  });

  it.each(['0', '0m', '0.0', '-1', '1.5m', 'lots', '2x', '1,5'])(
    'refuses %p',
    (value) => {
      expect(cpuError(value)).toMatch(/2.*0\.5.*500m/);
    },
  );
});

describe('memoryError', () => {
  it.each(['', '512Mi', '4Gi', '8G', '1073741824', '2Ei', '64Ki', '9K'])(
    'takes %p',
    (value) => {
      expect(memoryError(value)).toBeUndefined();
    },
  );

  it.each(['0Gi', '-1Gi', 'lots', '4Zi'])('refuses %p', (value) => {
    expect(memoryError(value)).toMatch(/512Mi.*4Gi/);
  });

  it('says what to write for a part of a unit', () => {
    expect(memoryError('1.5Gi')).toBe(
      'Memory takes whole numbers. For 1.5Gi, enter 1536Mi.',
    );
    expect(memoryError('0.5G')).toBe(
      'Memory takes whole numbers. For 0.5G, enter 500M.',
    );
    expect(memoryError('1.0001Gi')).toMatch(/512Mi.*4Gi/);
  });
});

describe('countError', () => {
  it.each(['', '1', '12'])('takes %p', (value) => {
    expect(countError(value)).toBeUndefined();
  });

  it.each(['0', '-1', '1.5', 'two'])('refuses %p', (value) => {
    expect(countError(value)).toBe('Enter a whole number of 1 or more.');
  });
});
