import { useI18n } from '../i18n';
import type { KeyValueRow } from '../utils/sandboxOptions';
import Field from './Field';
import KeyValueEditor from './KeyValueEditor';

type MetadataFieldProps = {
  kind: 'environment' | 'labels' | 'annotations';
  // Of the element and test ids: `${idPrefix}-add`, `${idPrefix}-key-0`,
  // `${idPrefix}-help`.
  idPrefix: string;
  rows: KeyValueRow[];
  onChange: (rows: KeyValueRow[]) => void;
  // In place of the usual explanation, where there is more to say.
  help?: string;
  hint: string;
  error?: string;
};

// Environment variables, labels or annotations: names with values, a row
// each. Read the rows with readEnvironment, readLabels or readAnnotations,
// which hold the gateway's rules for them.
const MetadataField: React.FC<MetadataFieldProps> = ({
  kind,
  idPrefix,
  rows,
  onChange,
  help,
  hint,
  error,
}) => {
  const { t } = useI18n('fields');
  return (
    <Field
      id={idPrefix}
      label={t(`${kind}.label`)}
      help={help ?? t(`${kind}.help`)}
      hint={hint}
      hintTestId={`${idPrefix}-help`}
      error={error}
      role="group"
    >
      <KeyValueEditor
        rows={rows}
        onChange={onChange}
        testIdPrefix={idPrefix}
        itemLabel={t(`${kind}.item`)}
        addLabel={t(`${kind}.add`)}
        keyPlaceholder={t(`${kind}.keyPlaceholder`)}
        valuePlaceholder={t(`${kind}.valuePlaceholder`)}
      />
    </Field>
  );
};

export default MetadataField;
