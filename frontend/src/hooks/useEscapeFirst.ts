import { useEffect, useRef } from 'react';

// While `isActive`, Escape is this layer's: it closes a tip or a list and
// goes no further. PatternFly's dialog listens for the key on the page, so
// without this the first Escape would close the dialog, and the form in it,
// along with the tip.
export const useEscapeFirst = (isActive: boolean, onEscape: () => void) => {
  const latest = useRef(onEscape);
  latest.current = onEscape;
  useEffect(() => {
    if (!isActive) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        latest.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isActive]);
};
