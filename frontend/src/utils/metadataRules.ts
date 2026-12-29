import { rowsToRecord, type KeyValueRow } from './sandboxOptions';

// What the gateway takes as a name, a label, an annotation and an environment
// variable: crates/openshell-server/src/grpc/validation.rs at v0.1.13. The
// forms check the same before they send, so that a refusal is said beside the
// field it is about. Lengths are counted in characters where the gateway
// counts bytes, so nothing is refused here that it would take.

// Templates and providers. A provider may have any name of this length.
export const MAX_OBJECT_NAME = 253;
// Sandboxes, workspaces and services, whose names are part of an address.
export const MAX_ROUTABLE_NAME = 19;

const MAX_VALUE = 8192;
const RESERVED_ENVIRONMENT = 'OPENSHELL_';
const RESERVED_ANNOTATION = 'internal.openshell.ai/';

// Why a name cannot be used, or undefined for one that can and for none.
export const nameLengthError = (
  name: string,
  maxLength: number,
): string | undefined =>
  name.length > maxLength
    ? `Use at most ${maxLength} characters; this name has ${name.length}.`
    : undefined;

// The same for a name that has to be a DNS label: every one but a provider's.
// The ID of a provider profile has no limit to its length.
export const nameError = (
  name: string,
  maxLength = Infinity,
): string | undefined => {
  if (/[^a-z0-9-]/.test(name)) {
    return 'Use lowercase letters, digits and hyphens only.';
  }
  if (name.startsWith('-') || name.endsWith('-')) {
    return 'A name has to start and end with a letter or digit.';
  }
  if (name.includes('--')) {
    return 'Use one hyphen at a time.';
  }
  return nameLengthError(name, maxLength);
};

type Reading = { record: Record<string, string>; error?: string };

const check = (
  { record, error }: Reading,
  problemOf: (key: string, value: string) => string | undefined,
): Reading => {
  const problem =
    error ??
    Object.entries(record)
      .map(([key, value]) => problemOf(key, value))
      .find(Boolean);
  return problem ? { record, error: problem } : { record };
};

const tooLong = (key: string): string =>
  `The value of "${key}" is over the limit of ${MAX_VALUE.toLocaleString('en-US')} characters`;

// Letters, digits, and - _ . between them, up to 63 characters.
const LABEL_TEXT =
  /^[\p{Alphabetic}\p{N}]([\p{Alphabetic}\p{N}._-]*[\p{Alphabetic}\p{N}])?$/u;
const LABEL_TEXT_RULE =
  "use letters, digits, '-', '_' and '.', starting and ending with a letter or digit";

const labelKeyProblem = (key: string): string | undefined => {
  const slash = key.indexOf('/');
  const name = key.slice(slash + 1);
  if (slash >= 0) {
    const prefix = key.slice(0, slash);
    if (
      !/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/.test(prefix) ||
      prefix.includes('..')
    ) {
      return `"${key}" needs a lowercase domain before the slash, as in example.com/team`;
    }
  }
  if (!LABEL_TEXT.test(name)) {
    return `"${key}" can't be a key: ${LABEL_TEXT_RULE}`;
  }
  if (name.length > 63) {
    return `"${key}" is too long: a key takes up to 63 characters`;
  }
  return undefined;
};

export const readLabels = (rows: KeyValueRow[]): Reading =>
  check(
    rowsToRecord(rows.map((row) => ({ ...row, value: row.value.trim() }))),
    (key, value) => {
      if (value && !LABEL_TEXT.test(value)) {
        return `"${value}" can't be a label's value: ${LABEL_TEXT_RULE}`;
      }
      if (value.length > 63) {
        return `The value of "${key}" is too long: a label takes up to 63 characters`;
      }
      return labelKeyProblem(key);
    },
  );

export const readAnnotations = (rows: KeyValueRow[]): Reading =>
  check(rowsToRecord(rows), (key, value) => {
    if (key.startsWith(RESERVED_ANNOTATION)) {
      return `Keys that start with ${RESERVED_ANNOTATION} are reserved for the gateway`;
    }
    return value.length > MAX_VALUE ? tooLong(key) : labelKeyProblem(key);
  });

export const readEnvironment = (rows: KeyValueRow[]): Reading =>
  check(rowsToRecord(rows), (key, value) => {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      return `"${key}" can't be a variable's name: use letters, digits and underscores, not starting with a digit`;
    }
    if (key.startsWith(RESERVED_ENVIRONMENT)) {
      return `Names that start with ${RESERVED_ENVIRONMENT} are reserved for OpenShell`;
    }
    if (/\p{Cc}/u.test(value)) {
      return `The value of "${key}" has to be one line, without tabs`;
    }
    return value.length > MAX_VALUE ? tooLong(key) : undefined;
  });
