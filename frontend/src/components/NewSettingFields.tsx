import { useI18n } from '../i18n';
import { KNOWN_SETTINGS, withKey } from '../utils/gatewaySettings';
import type { SettingDraft } from '../utils/gatewaySettings';
import Field from './Field';
import SettingValueField from './SettingValueField';
import SuggestInput from './SuggestInput';

type NewSettingFieldsProps = {
  // Of the element ids: `${id}-key`, `${id}-value`.
  id: string;
  // Of the test ids: `${testIdPrefix}-key`, `${testIdPrefix}-value`.
  testIdPrefix: string;
  draft: SettingDraft;
  onChange: (draft: SettingDraft) => void;
  keyError?: string;
  keyErrorTestId?: string;
  // Where the value applies, when that is not everywhere.
  valueHint?: string;
};

// The key and the value of a setting to add, on the gateway or on a sandbox.
// Choosing a setting OpenShell documents brings its type, and the values it
// takes where those are few.
const NewSettingFields: React.FC<NewSettingFieldsProps> = ({
  id,
  testIdPrefix,
  draft,
  onChange,
  keyError,
  keyErrorTestId,
  valueHint,
}) => {
  const { t } = useI18n('fields');
  const known = KNOWN_SETTINGS[draft.key.trim()];
  return (
    <>
      <Field
        id={`${id}-key`}
        label={t('setting.key.label')}
        help={t('setting.key.help')}
        hint={known?.description ?? t('setting.key.hint')}
        hintTestId={keyError ? keyErrorTestId : undefined}
        error={keyError}
        isRequired
      >
        <SuggestInput
          id={`${id}-key`}
          data-testid={`${testIdPrefix}-key`}
          label={t('setting.key.label')}
          options={Object.entries(KNOWN_SETTINGS).map(
            ([value, { description }]) => ({ value, description }),
          )}
          value={draft.key}
          onChange={(key) => onChange(withKey(draft, key))}
          isInvalid={Boolean(keyError)}
          isRequired
        />
      </Field>
      <Field
        id={`${id}-value`}
        label={t('setting.value.label')}
        help={t('setting.value.help')}
        hint={
          [valueHint, !known && t('setting.value.typeHint')]
            .filter(Boolean)
            .join(' ') || undefined
        }
      >
        <SettingValueField
          id={`${id}-value`}
          valueTestId={`${testIdPrefix}-value`}
          type={draft.type}
          canChooseType={!known}
          allowedValues={known?.allowedValues}
          text={draft.text}
          onChange={(type, text) => onChange({ ...draft, type, text })}
        />
      </Field>
    </>
  );
};

export default NewSettingFields;
