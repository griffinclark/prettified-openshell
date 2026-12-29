import {
  Button,
  InputGroup,
  InputGroupItem,
  TextInput,
} from '@patternfly/react-core';
import { MinusIcon, PlusIcon } from '@patternfly/react-icons';

type Direction = 1 | -1;

type StepperInputProps = {
  id: string;
  // The field's label, for the names of the two buttons.
  label: string;
  // The text of the field. It may be empty, or not a number: what is typed is
  // kept, and the form says what is wrong with it.
  value: string;
  onChange: (value: string) => void;
  min?: number;
  max?: number;
  // What the first press of + gives an empty field. The smallest value unless
  // another is likelier.
  start?: number;
  // A field that has to hold a number stops at the smallest one. Any other is
  // emptied by one press more.
  isRequired?: boolean;
  isDisabled?: boolean;
  isInvalid?: boolean;
  placeholder?: string;
  // A field that does not count in whole numbers says what a step is, and is
  // told of one apart from what is typed.
  step?: (value: string, direction: Direction) => string;
  onStep?: (value: string) => void;
  inputMode?: 'numeric' | 'decimal';
  onBlur?: () => void;
  // Shown in the same frame, after the buttons: a unit.
  after?: React.ReactNode;
  'aria-label'?: string;
  'data-testid'?: string;
};

// A number with a button on either side to count it down and up. PatternFly's
// own NumberInput cannot be empty: it turns an optional field that was only
// passed through into a zero.
const StepperInput: React.FC<StepperInputProps> = ({
  id,
  label,
  value,
  onChange,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  start = min,
  isRequired = false,
  isDisabled = false,
  isInvalid = false,
  placeholder,
  step,
  onStep = onChange,
  inputMode = 'numeric',
  onBlur,
  after,
  'aria-label': ariaLabel,
  'data-testid': testId,
}) => {
  const count = (text: string, direction: Direction): string => {
    const isNumber = /^\d+$/.test(text.trim());
    if (direction === 1) {
      return String(
        isNumber ? Math.min(max, Math.max(min, Number(text) + 1)) : start,
      );
    }
    if (!isNumber) {
      return text;
    }
    const next = Math.min(max, Number(text) - 1);
    return next >= min ? String(next) : isRequired ? String(min) : '';
  };
  const next = (direction: Direction) => (step ?? count)(value, direction);
  const move = (direction: Direction) => {
    if (next(direction) !== value) {
      onStep(next(direction));
    }
  };

  const button = (direction: Direction) => (
    <InputGroupItem>
      <Button
        variant="control"
        icon={direction === 1 ? <PlusIcon /> : <MinusIcon />}
        aria-label={`${direction === 1 ? 'Increase' : 'Decrease'} ${label}`}
        onClick={() => move(direction)}
        isDisabled={isDisabled || next(direction) === value}
      />
    </InputGroupItem>
  );

  return (
    <InputGroup>
      {button(-1)}
      <InputGroupItem isFill>
        <TextInput
          id={id}
          data-testid={testId}
          aria-label={ariaLabel}
          inputMode={inputMode}
          autoComplete="off"
          value={value}
          placeholder={placeholder}
          isRequired={isRequired}
          isDisabled={isDisabled}
          validated={isInvalid ? 'error' : 'default'}
          onChange={(_event, text) => onChange(text)}
          onBlur={onBlur}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
              event.preventDefault();
              move(event.key === 'ArrowUp' ? 1 : -1);
            }
          }}
        />
      </InputGroupItem>
      {button(1)}
      {after}
    </InputGroup>
  );
};

export default StepperInput;
