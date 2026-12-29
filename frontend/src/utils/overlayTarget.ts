// Where a list or tip that belongs to `element` is drawn: over everything,
// so that a scrolling form does not cut it off, but inside the dialog it
// belongs to. A dialog keeps the keyboard within itself, and gives that up
// when something outside it is clicked.
export const overlayTarget = (element: Element | null): HTMLElement =>
  element?.closest<HTMLElement>('.pf-v6-c-backdrop > *') ?? document.body;
