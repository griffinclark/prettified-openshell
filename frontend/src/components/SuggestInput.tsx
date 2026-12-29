import { useRef, useState } from 'react';
import {
  MenuToggle,
  Select,
  SelectList,
  SelectOption,
  TextInputGroup,
  TextInputGroupMain,
} from '@patternfly/react-core';

import { useEscapeFirst } from '../hooks/useEscapeFirst';
import { overlayTarget } from '../utils/overlayTarget';

export type Suggestion = { value: string; description?: string };

type SuggestInputProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  // What is known to be supported. The field takes any other text too, so
  // that a gateway newer than this list can be given what it knows.
  options: Suggestion[];
  placeholder?: string;
  isRequired?: boolean;
  isInvalid?: boolean;
  'data-testid'?: string;
};

// A text field with a list of what is supported. Opened, the list shows all
// of it; typing narrows it.
const SuggestInput: React.FC<SuggestInputProps> = ({
  id,
  label,
  value,
  onChange,
  options,
  placeholder,
  isRequired,
  isInvalid,
  'data-testid': testId,
}) => {
  const [isOpen, setOpen] = useState(false);
  const [isNarrowed, setNarrowed] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);

  const term = isNarrowed ? value.trim().toLowerCase() : '';
  const shown = options.filter((option) =>
    option.value.toLowerCase().includes(term),
  );
  const isListOpen = isOpen && shown.length > 0;
  const optionId = (index: number) => `${id}-option-${index}`;

  const open = (narrowed: boolean, first = -1) => {
    setNarrowed(narrowed);
    setActive(first);
    setOpen(true);
  };
  const close = () => {
    setActive(-1);
    setOpen(false);
  };
  const choose = (choice: string) => {
    onChange(choice);
    close();
    input.current?.focus();
  };
  useEscapeFirst(isListOpen, close);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (!isListOpen) {
        open(false, step === 1 ? 0 : options.length - 1);
      } else {
        setActive(
          (current) =>
            (Math.max(current, step === 1 ? -1 : 0) + step + shown.length) %
            shown.length,
        );
      }
    } else if (event.key === 'Enter' && isListOpen && shown[active]) {
      event.preventDefault();
      choose(shown[active].value);
    }
  };

  return (
    <Select
      id={`${id}-list`}
      variant="typeahead"
      isOpen={isListOpen}
      selected={value}
      onSelect={(_event, choice) => choose(String(choice))}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      popperProps={{
        appendTo: () => overlayTarget(input.current),
        // Long descriptions wrap instead of widening the list past the window.
        maxWidth: 'min(28rem, calc(100vw - 2rem))',
      }}
      isScrollable
      toggle={(ref) => (
        <MenuToggle
          ref={ref}
          variant="typeahead"
          aria-label={`Show choices for ${label}`}
          onClick={() => (isListOpen ? close() : open(false))}
          isExpanded={isListOpen}
          isFullWidth
          status={isInvalid ? 'danger' : undefined}
        >
          <TextInputGroup isPlain>
            <TextInputGroupMain
              inputId={id}
              innerRef={input}
              value={value}
              onChange={(_event, text) => {
                onChange(text);
                open(true);
              }}
              onKeyDown={onKeyDown}
              placeholder={placeholder}
              aria-label={label}
              role="combobox"
              isExpanded={isListOpen}
              aria-controls={`${id}-options`}
              aria-activedescendant={active >= 0 ? optionId(active) : undefined}
              autoComplete="off"
              inputProps={{
                'data-testid': testId,
                required: isRequired,
                'aria-invalid': isInvalid || undefined,
              }}
            />
          </TextInputGroup>
        </MenuToggle>
      )}
    >
      <SelectList id={`${id}-options`}>
        {shown.map((option, index) => (
          <SelectOption
            key={option.value}
            id={optionId(index)}
            value={option.value}
            description={option.description}
            isFocused={index === active}
          >
            {option.value}
          </SelectOption>
        ))}
      </SelectList>
    </Select>
  );
};

export default SuggestInput;
