import { useState } from 'react';
import {
  FormSelect,
  FormSelectOption,
  InputGroupItem,
} from '@patternfly/react-core';

import StepperInput from './StepperInput';
import {
  splitQuantity,
  stepQuantity,
  toQuantity,
  type Unit,
} from '../utils/quantities';

type QuantityInputProps = {
  id: string;
  label: string;
  // The units there are to choose from: CPU_UNITS, MEMORY_UNITS or
  // DURATION_UNITS.
  units: Unit[];
  // The number and the unit in one, as it is sent: "4Gi". Empty for none.
  value: string;
  onChange: (value: string) => void;
  isInvalid?: boolean;
  placeholder?: string;
  'data-testid'?: string;
};

// An amount, with buttons to step it and a list of the units it can be in.
// "512Mi" typed or pasted into the number sets both.
const QuantityInput: React.FC<QuantityInputProps> = ({
  id,
  label,
  units,
  value,
  onChange,
  isInvalid,
  placeholder,
  'data-testid': testId,
}) => {
  // The unit a bare number gets: the one chosen, or the one the value had
  // when typing began.
  const [chosen, setChosen] = useState<Unit>(
    () => units.find((unit) => unit.isDefault) ?? units[0],
  );
  // What is being typed. It is shown as typed until the field is left, since
  // taking "512M" apart at once would leave "i" of "512Mi" nowhere to go.
  const [draft, setDraft] = useState<string>();

  const { amount, unit } = splitQuantity(value, units);
  const shown = unit ?? chosen;
  // A draft of a value that was since set from outside is over.
  const isTyping =
    draft !== undefined && toQuantity(draft, chosen, units) === value;

  const type = (text: string) => {
    const base = isTyping ? chosen : shown;
    setChosen(base);
    setDraft(text);
    onChange(toQuantity(text, base, units));
  };
  // Settles on a unit and an amount, and sends the two together.
  const settle = (nextAmount: string, nextUnit: Unit) => {
    setChosen(nextUnit);
    setDraft(undefined);
    onChange(nextAmount && toQuantity(nextAmount, nextUnit, units));
  };

  return (
    <StepperInput
      id={id}
      data-testid={testId}
      label={label}
      value={isTyping ? draft : amount}
      onChange={type}
      step={(_text, direction) => stepQuantity(amount, shown, direction)}
      onStep={(next) => settle(next, shown)}
      onBlur={() => {
        setChosen(shown);
        setDraft(undefined);
      }}
      inputMode="decimal"
      isInvalid={isInvalid}
      placeholder={placeholder}
      after={
        <InputGroupItem>
          <FormSelect
            aria-label={`${label} unit`}
            data-testid={testId && `${testId}-unit`}
            value={shown.suffix}
            onChange={(_event, suffix) =>
              settle(
                amount,
                units.find((option) => option.suffix === suffix) ?? shown,
              )
            }
            // The number gives way in a narrow window, not the unit's name.
            style={{ minWidth: '8rem' }}
          >
            {units
              .filter((option) => !option.isRare || option === shown)
              .map((option) => (
                <FormSelectOption
                  key={option.suffix}
                  value={option.suffix}
                  label={option.label}
                />
              ))}
          </FormSelect>
        </InputGroupItem>
      }
    />
  );
};

export default QuantityInput;
