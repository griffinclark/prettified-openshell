import { useEffect, useRef, useState } from 'react';

// A menu under a button, with the keys a menu has: arrows move, Escape
// closes it and goes back to the button. The caller renders both, the menu
// only while isOpen, with an element around them that takes the anchor.
const useMenu = () => {
  const [isOpen, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);

  const items = () =>
    Array.from(
      anchor.current?.querySelectorAll<HTMLElement>(
        '[role=menuitem]:not(:disabled)',
      ) ?? [],
    );

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    items()[0]?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [isOpen]);

  return {
    isOpen,
    anchor,
    button: {
      'aria-haspopup': 'menu' as const,
      'aria-expanded': isOpen,
      onClick: () => setOpen(!isOpen),
    },
    list: {
      role: 'menu',
      tabIndex: -1,
      onClick: (event: React.MouseEvent) => {
        if ((event.target as Element).closest('[role=menuitem]')) {
          setOpen(false);
        }
      },
      onKeyDown: (event: React.KeyboardEvent) => {
        const all = items();
        const at = all.indexOf(document.activeElement as HTMLElement);
        const to = {
          ArrowDown: (at + 1) % all.length,
          ArrowUp: (at - 1 + all.length) % all.length,
          Home: 0,
          End: all.length - 1,
        }[event.key];
        if (to !== undefined) {
          event.preventDefault();
          all[to]?.focus();
        } else if (event.key === 'Escape' || event.key === 'Tab') {
          event.stopPropagation();
          setOpen(false);
          anchor.current?.querySelector('button')?.focus();
        }
      },
    },
  };
};

export default useMenu;
