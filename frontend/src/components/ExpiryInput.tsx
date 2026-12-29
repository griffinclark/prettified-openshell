import { useRef, useState } from 'react';
import {
  Button,
  CalendarMonth,
  InputGroup,
  InputGroupItem,
  Popover,
  TextInput,
} from '@patternfly/react-core';
import { CalendarAltIcon } from '@patternfly/react-icons';

import { useEscapeFirst } from '../hooks/useEscapeFirst';
import { useI18n } from '../i18n';
import { overlayTarget } from '../utils/overlayTarget';
import { parseCredentialExpiry } from '../utils/providerCredentials';

type ExpiryInputProps = {
  id: string;
  // The field's label, for the name of the calendar's button.
  label: string;
  value: string;
  onChange: (value: string) => void;
  isInvalid?: boolean;
  placeholder?: string;
};

const asText = (date: Date): string =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');

// When something expires: typed, to the second if need be, or a day picked
// from a calendar. What is typed is read by parseCredentialExpiry.
const ExpiryInput: React.FC<ExpiryInputProps> = ({
  id,
  label,
  value,
  onChange,
  isInvalid,
  placeholder,
}) => {
  const { t } = useI18n('fields');
  const [isOpen, setOpen] = useState(false);
  const field = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // Where the calendar opens. It goes back there, and takes the focus, every
  // time it is given another date, so this one stays as it was on opening.
  const [start, setStart] = useState(() => new Date());

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  useEscapeFirst(isOpen, close);

  return (
    <InputGroup innerRef={field}>
      <InputGroupItem isFill>
        <TextInput
          id={id}
          data-testid={id}
          value={value}
          onChange={(_event, text) => onChange(text)}
          validated={isInvalid ? 'error' : 'default'}
          placeholder={placeholder}
        />
      </InputGroupItem>
      <InputGroupItem>
        <Popover
          aria-label={t('provider.expiry.choose', { label })}
          isVisible={isOpen}
          // A press elsewhere, which takes the focus with it.
          shouldClose={() => setOpen(false)}
          showClose={false}
          // It would pull the focus back from the field someone clicks into.
          withFocusTrap={false}
          hasNoPadding
          hasAutoWidth
          // At the end of the field, or in a narrow window across it.
          position="bottom-end"
          flipBehavior={['bottom-end', 'bottom', 'top-end', 'top']}
          appendTo={() => overlayTarget(button.current)}
          bodyContent={
            <CalendarMonth
              date={start}
              // The day as it is written, which parseCredentialExpiry reads
              // as its first moment in UTC.
              validators={[
                (date) => Boolean(parseCredentialExpiry(asText(date))),
              ]}
              onChange={(_event, date) => {
                onChange(asText(date));
                close();
              }}
              isDateFocused
            />
          }
          triggerRef={field}
        />
        <Button
          ref={button}
          variant="control"
          icon={<CalendarAltIcon />}
          aria-label={t('provider.expiry.choose', { label })}
          // The popover closes on the press itself, before the click is seen.
          onPointerDown={() => {
            wasOpen.current = isOpen;
          }}
          onClick={() => {
            setStart(new Date(parseCredentialExpiry(value) || Date.now()));
            setOpen(!wasOpen.current);
            wasOpen.current = false;
          }}
        />
      </InputGroupItem>
    </InputGroup>
  );
};

export default ExpiryInput;
