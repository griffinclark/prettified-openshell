import { FormGroup } from '@patternfly/react-core';

import FieldHelp from './FieldHelp';
import FieldHint from './FieldHint';

type FieldProps = {
  // Of the control inside.
  id: string;
  label: string;
  // Behind the icon beside the label: what the field means and how it is
  // used. See FieldHelp.
  help?: React.ReactNode;
  // Under the control: the form a value takes, its limits and what follows
  // from it. See FieldHint.
  hint?: React.ReactNode;
  hintVariant?: 'default' | 'warning';
  error?: string;
  isRequired?: boolean;
  // "group" where the field is several controls.
  role?: string;
  helpTestId?: string;
  hintTestId?: string;
  children: React.ReactNode;
};

// A field of a form: its label with an explanation beside it, the control,
// and what to know or correct under it.
const Field: React.FC<FieldProps> = ({
  id,
  label,
  help,
  hint,
  hintVariant,
  error,
  isRequired,
  role,
  helpTestId,
  hintTestId,
  children,
}) => (
  <FormGroup
    label={label}
    labelHelp={
      help ? (
        <FieldHelp label={label} data-testid={helpTestId}>
          {help}
        </FieldHelp>
      ) : undefined
    }
    isRequired={isRequired}
    fieldId={id}
    role={role}
  >
    {children}
    <FieldHint error={error} variant={hintVariant} data-testid={hintTestId}>
      {hint}
    </FieldHint>
  </FormGroup>
);

export default Field;
