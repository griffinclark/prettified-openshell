import { emptySettingText, type SettingType } from './settings';

// What each setting the gateway registers does, its default and the values
// it takes. The gateway's API lists the keys but not what they mean (the CLI
// and TUI link the registry in), so this is read from upstream's registry,
// REGISTERED_SETTINGS in crates/openshell-core/src/settings.rs, at v0.1.12.
// A key not listed here is shown as it is.

export type KnownSetting = {
  // The type the gateway takes its value in.
  type: SettingType;
  description: string;
  // What the gateway does while the key is unset.
  unsetMeans: string;
  // The values a string key accepts; the gateway refuses any other.
  allowedValues?: string[];
};

export const KNOWN_SETTINGS: Record<string, KnownSetting> = {
  ocsf_json_enabled: {
    type: 'boolean',
    description:
      'Writes each sandbox event as an OCSF JSON record to stderr and to /var/log/openshell-ocsf*.jsonl, beside the usual log lines.',
    unsetMeans: 'false: plain log lines only',
  },
  ocsf_schema_version: {
    type: 'string',
    description:
      'Deprecated: OpenShell ignores it and writes OCSF 1.8.0 records only.',
    unsetMeans: 'no effect',
  },
  agent_policy_proposals_enabled: {
    type: 'boolean',
    description:
      "Lets the agent in a sandbox propose policy changes itself, through the policy_advisor skill and the policy.local API. Proposals from denied connections don't need it.",
    unsetMeans: 'false: only denied connections make proposals',
  },
  proposal_approval_mode: {
    type: 'string',
    description:
      'auto approves a proposal the prover finds no risk in; one with a finding still waits for a person. manual sends every proposal to review.',
    unsetMeans: 'manual',
    allowedValues: ['manual', 'auto'],
  },
};

// A setting being entered: its key, and its value as a type and a text.
export type SettingDraft = { key: string; type: SettingType; text: string };

export const NEW_SETTING: SettingDraft = { key: '', type: 'string', text: '' };

// What the value control starts from for a setting without a value.
export const startOf = (key: string): Omit<SettingDraft, 'key'> => {
  const known = KNOWN_SETTINGS[key];
  const type = known?.type ?? 'string';
  return { type, text: known?.allowedValues?.[0] ?? emptySettingText(type) };
};

// The draft under another key. A value entered already stays, unless the new
// key is a setting that does not take it.
export const withKey = (draft: SettingDraft, key: string): SettingDraft => {
  const known = KNOWN_SETTINGS[key.trim()];
  const fits =
    !known ||
    (known.type === draft.type &&
      (known.allowedValues?.includes(draft.text) ?? true));
  return fits ? { ...draft, key } : { key, ...startOf(key.trim()) };
};
