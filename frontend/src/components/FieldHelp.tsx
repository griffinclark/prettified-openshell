import { useEffect, useRef, useState } from 'react';
import { FormGroupLabelHelp, Tooltip } from '@patternfly/react-core';

import { useEscapeFirst } from '../hooks/useEscapeFirst';
import { overlayTarget } from '../utils/overlayTarget';

type FieldHelpProps = {
  // The field's label, for the button's accessible name.
  label: string;
  // Words only: a tip cannot be tabbed into.
  children: React.ReactNode;
  'data-testid'?: string;
};

// How long the pointer may take from the icon to the tip.
const LEAVE_MS = 150;

// The help icon beside a field's label: what the field means and how it is
// used, in a sentence or two. It opens on hover, on keyboard focus and on a
// tap. What a value has to look like, and what follows from it, goes under
// the field instead, where nobody has to look for it.
const FieldHelp: React.FC<FieldHelpProps> = ({
  label,
  children,
  'data-testid': testId,
}) => {
  const [isOpen, setOpen] = useState(false);
  const button = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const leaving = useRef<number>();

  const open = () => {
    window.clearTimeout(leaving.current);
    setOpen(true);
  };
  const close = () => {
    window.clearTimeout(leaving.current);
    setOpen(false);
  };
  const leave = () => {
    window.clearTimeout(leaving.current);
    // One opened from the keyboard stays until focus moves on.
    if (document.activeElement !== button.current) {
      leaving.current = window.setTimeout(() => setOpen(false), LEAVE_MS);
    }
  };

  useEffect(() => () => window.clearTimeout(leaving.current), []);
  useEscapeFirst(isOpen, close);
  // A tap opens the tip in a browser that gives a tapped button no focus,
  // so losing focus cannot be what closes it there.
  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    const onPointerDown = (event: Event) => {
      const target = event.target as Node;
      if (!button.current?.contains(target) && !tip.current?.contains(target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () =>
      document.removeEventListener('pointerdown', onPointerDown, true);
  }, [isOpen]);

  return (
    <Tooltip
      content={<div ref={tip}>{children}</div>}
      trigger="manual"
      isVisible={isOpen}
      isContentLeftAligned
      // Lined up with the start of the label. Centred on the icon, a tip runs
      // off the left of a narrow window, and PatternFly does not push it back.
      triggerRef={() =>
        button.current?.closest<HTMLElement>('.pf-v6-c-form__group-label') ??
        (button.current as HTMLElement)
      }
      position="top-start"
      // Read out as the button's description, so not announced a second time.
      aria-live="off"
      flipBehavior={['top-start', 'bottom-start', 'top-end', 'bottom-end']}
      maxWidth="min(22rem, calc(100vw - 5rem))"
      entryDelay={0}
      exitDelay={0}
      appendTo={() => overlayTarget(button.current)}
      onMouseEnter={open}
      onMouseLeave={leave}
    >
      <FormGroupLabelHelp
        ref={button}
        aria-label={`More about ${label}`}
        data-testid={testId}
        onMouseEnter={open}
        onMouseLeave={leave}
        onFocus={open}
        onBlur={close}
        onClick={open}
        // Large enough to hit, without making the label's line any taller.
        style={{ minWidth: 24, minHeight: 24, marginBlock: -4 }}
      />
    </Tooltip>
  );
};

export default FieldHelp;
