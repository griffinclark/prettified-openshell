import { TextInput } from '@patternfly/react-core';

import { useI18n } from '../../i18n';
import { MAX_ROUTABLE_NAME, nameError } from '../../utils/metadataRules';
import Field from '../Field';

type SandboxNameFieldProps = {
  idPrefix: string;
  value: string;
  onChange: (value: string) => void;
};

// The name of a sandbox being created, which may be left to the gateway.
const SandboxNameField: React.FC<SandboxNameFieldProps> = ({
  idPrefix,
  value,
  onChange,
}) => {
  const { t } = useI18n('fields');
  const error = nameError(value, MAX_ROUTABLE_NAME);
  return (
    <Field
      id={`${idPrefix}-name`}
      label={t('sandboxName.label')}
      help={t('sandboxName.help')}
      hint={t('sandboxName.hint')}
      hintTestId={`${idPrefix}-name-help`}
      error={error}
    >
      <TextInput
        id={`${idPrefix}-name`}
        data-testid={`${idPrefix}-name-input`}
        value={value}
        onChange={(_event, text) => onChange(text)}
        validated={error ? 'error' : 'default'}
      />
    </Field>
  );
};

export default SandboxNameField;
