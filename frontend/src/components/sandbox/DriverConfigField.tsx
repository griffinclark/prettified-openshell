import { TextArea } from '@patternfly/react-core';

import { useI18n } from '../../i18n';
import Field from '../Field';

type DriverConfigFieldProps = {
  idPrefix: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
};

// Settings of one compute driver, as JSON. Read it with parseDriverConfig.
const DriverConfigField: React.FC<DriverConfigFieldProps> = ({
  idPrefix,
  value,
  onChange,
  error,
}) => {
  const { t } = useI18n('fields');
  return (
    <Field
      id={`${idPrefix}-driver-config`}
      label={t('driverConfig.label')}
      help={t('driverConfig.help')}
      hint={t('driverConfig.hint')}
      hintTestId={`${idPrefix}-driver-config-help`}
      error={error}
    >
      <TextArea
        id={`${idPrefix}-driver-config`}
        data-testid={`${idPrefix}-driver-config-input`}
        value={value}
        onChange={(_event, text) => onChange(text)}
        rows={4}
        resizeOrientation="vertical"
        className="pf-v6-u-font-family-monospace"
        placeholder='{"kubernetes": {"pod": {"node_selector": {"pool": "gpu"}}}}'
        validated={error ? 'error' : 'default'}
      />
    </Field>
  );
};

export default DriverConfigField;
