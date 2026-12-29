import {
  FormHelperText,
  HelperText,
  HelperTextItem,
} from '@patternfly/react-core';

type FieldHintProps = {
  // What is wrong with the value. It takes the place of the hint, and is read
  // out when it appears.
  error?: string;
  variant?: 'default' | 'warning';
  children?: React.ReactNode;
  'data-testid'?: string;
};

// The line under a field: the form a value takes, its limits and what follows
// from it, or what to correct. What the field is for goes in FieldHelp.
const FieldHint: React.FC<FieldHintProps> = ({
  error,
  variant = 'default',
  children,
  'data-testid': testId,
}) =>
  error || children ? (
    <FormHelperText>
      <HelperText isLiveRegion>
        <HelperTextItem
          variant={error ? 'error' : variant}
          data-testid={testId}
        >
          {error ?? children}
        </HelperTextItem>
      </HelperText>
    </FormHelperText>
  ) : null;

export default FieldHint;
