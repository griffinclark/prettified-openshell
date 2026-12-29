// CPU, memory and durations as the gateway takes them: a number and a unit in
// one string ("500m", "4Gi", "30s"). The form shows the two apart, so that
// the units there are can be chosen from, and still takes them typed or
// pasted together.

export type Unit = {
  // What follows the number in the value that is sent.
  suffix: string;
  label: string;
  // Other ways the unit is written, in lower case.
  aliases: string[];
  // What the buttons beside the field add or take away.
  step: number;
  // An amount below the first step worth stopping at: half a core.
  least?: number;
  // The unit a number gets when none was chosen.
  isDefault?: boolean;
  // Taken when typed or already in use, and otherwise not listed.
  isRare?: boolean;
  // The next unit down and how many of it make one, for turning a part of
  // this unit into a whole number of that one.
  smaller?: { suffix: string; factor: number };
};

export const CPU_UNITS: Unit[] = [
  {
    suffix: '',
    label: 'cores',
    aliases: ['core', 'cores', 'cpu', 'cpus', 'vcpu', 'vcpus'],
    step: 1,
    least: 0.5,
    isDefault: true,
  },
  {
    suffix: 'm',
    label: 'millicores',
    aliases: ['m', 'millicore', 'millicores'],
    step: 250,
  },
];

const binary = (letter: string, smaller: string, step = 1): Unit => ({
  suffix: `${letter}i`,
  label: `${letter}iB`,
  aliases: [`${letter}i`, `${letter}ib`].map((name) => name.toLowerCase()),
  step,
  smaller: { suffix: smaller, factor: 1024 },
});

const decimal = (letter: string, smaller: string, step = 1): Unit => ({
  suffix: letter,
  label: `${letter}B`,
  aliases: [letter, `${letter}B`].map((name) => name.toLowerCase()),
  step,
  smaller: { suffix: smaller, factor: 1000 },
});

const rare = (unit: Unit): Unit => ({ ...unit, isRare: true });

export const MEMORY_UNITS: Unit[] = [
  binary('M', 'Ki', 256),
  { ...binary('G', 'Mi'), isDefault: true },
  binary('T', 'Gi'),
  decimal('M', 'K', 250),
  decimal('G', 'M'),
  decimal('T', 'G'),
  rare({
    suffix: '',
    label: 'bytes',
    aliases: ['b', 'byte', 'bytes'],
    step: 1024,
  }),
  rare(binary('K', '', 256)),
  rare(binary('P', 'Ti')),
  rare(binary('E', 'Pi')),
  rare(decimal('K', '', 250)),
  rare(decimal('P', 'T')),
  rare(decimal('E', 'P')),
];

// What `--ready-within` takes: whole seconds, minutes or hours.
export const DURATION_UNITS: Unit[] = [
  {
    suffix: 's',
    label: 'seconds',
    aliases: ['s', 'sec', 'secs', 'second', 'seconds'],
    step: 5,
    isDefault: true,
  },
  {
    suffix: 'm',
    label: 'minutes',
    aliases: ['m', 'min', 'mins', 'minute', 'minutes'],
    step: 1,
  },
  {
    suffix: 'h',
    label: 'hours',
    aliases: ['h', 'hr', 'hrs', 'hour', 'hours'],
    step: 1,
  },
];

const NUMBER = String.raw`\d+\.?\d*|\.\d+`;
const AMOUNT = new RegExp(`^(?:${NUMBER})$`);
const QUANTITY = new RegExp(String.raw`^(${NUMBER})\s*([a-z]*)$`, 'i');

// A number, and the unit written after it if there is one. Undefined for
// anything else, a unit that is not among `units` included.
const read = (
  text: string,
  units: Unit[],
): { amount: string; unit?: Unit } | undefined => {
  const match = QUANTITY.exec(text.trim());
  if (!match) {
    return undefined;
  }
  const [, amount, name] = match;
  if (!name) {
    return { amount };
  }
  const unit =
    units.find((candidate) => candidate.suffix === name) ??
    units.find((candidate) => candidate.aliases.includes(name.toLowerCase()));
  return unit && { amount, unit };
};

// The value that text in a field with `shown` as its unit stands for. A unit
// written with the number wins, and text that is no quantity stays as it is,
// for the form to point at.
export const toQuantity = (
  text: string,
  shown: Unit,
  units: Unit[],
): string => {
  const found = read(text, units);
  return found ? `${found.amount}${(found.unit ?? shown).suffix}` : text.trim();
};

// A value as its amount and its unit. Without a unit it is one that needs
// correcting.
export const splitQuantity = (
  value: string,
  units: Unit[],
): { amount: string; unit?: Unit } => {
  const found = read(value, units);
  const unit =
    found && (found.unit ?? units.find((candidate) => !candidate.suffix));
  return unit ? { amount: found.amount, unit } : { amount: value };
};

// The amount one step up or down, to the next multiple of the unit's step.
// Below the first step the field is empty again, since every field here is
// optional.
export const stepQuantity = (
  amount: string,
  unit: Unit,
  direction: 1 | -1,
): string => {
  const isAmount = AMOUNT.test(amount);
  if (direction === 1) {
    const current = isAmount ? Number(amount) : 0;
    return String((Math.floor(current / unit.step) + 1) * unit.step);
  }
  if (!isAmount) {
    return amount;
  }
  const current = Number(amount);
  const previous = (Math.ceil(current / unit.step) - 1) * unit.step;
  if (previous > 0) {
    return String(previous);
  }
  return unit.least && current > unit.least ? String(unit.least) : '';
};

// Why the gateway would refuse a CPU quantity, as `openshell sandbox create
// --cpu` checks it (validate_cpu_quantity). Undefined for one it takes, and
// for none.
export const cpuError = (value: string): string | undefined => {
  const { amount, unit } = splitQuantity(value, CPU_UNITS);
  const isTaken =
    unit &&
    Number(amount) > 0 &&
    (unit.suffix === '' ? AMOUNT.test(amount) : /^\d+$/.test(amount));
  return !value || isTaken
    ? undefined
    : 'Enter cores such as 2 or 0.5, or millicores such as 500m.';
};

// The same for memory (validate_memory_quantity), which takes whole numbers
// only.
export const memoryError = (value: string): string | undefined => {
  if (!value) {
    return undefined;
  }
  const { amount, unit } = splitQuantity(value, MEMORY_UNITS);
  if (unit && /^\d+$/.test(amount) && Number(amount) > 0) {
    return undefined;
  }
  const whole = unit?.smaller ? Number(amount) * unit.smaller.factor : 0;
  if (unit?.smaller && whole > 0 && Number.isInteger(whole)) {
    return `Memory takes whole numbers. For ${value}, enter ${whole}${unit.smaller.suffix}.`;
  }
  return 'Enter a whole number above zero, such as 512Mi or 4Gi.';
};

// Why a count cannot be used: a number of GPUs, or of sandboxes kept ready.
export const countError = (value: string): string | undefined =>
  !value || /^0*[1-9]\d*$/.test(value)
    ? undefined
    : 'Enter a whole number of 1 or more.';

export const MAX_PORT = 65535;

export const portError = (value: string): string | undefined =>
  !value.trim() ||
  (/^\s*\d{1,5}\s*$/.test(value) &&
    Number(value) >= 1 &&
    Number(value) <= MAX_PORT)
    ? undefined
    : `Enter a port from 1 to ${MAX_PORT}.`;

// Why the resources of a sandbox cannot be sent as they are, if they cannot.
export const resourcesError = (
  cpu: string,
  memory: string,
  gpuCount: string,
): string | undefined =>
  cpuError(cpu) ?? memoryError(memory) ?? countError(gpuCount);
