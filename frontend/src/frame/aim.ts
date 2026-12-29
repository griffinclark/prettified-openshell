import type { MouseEvent } from 'react';

// How long what is on the page has to stand still before a click counts.
const STILL_MS = 500;

let movedAt = -Infinity;

// To be called when something that allows access appeared, went or moved.
export const moved = (): void => {
  movedAt = performance.now();
};

// Whether a click was meant for what is under it: not the second half of a
// double click, and not one aimed at what was there a moment ago. The keyboard
// clicks what has the focus, wherever that is.
export const isAimed = ({ detail }: MouseEvent): boolean =>
  detail === 0 || (detail === 1 && performance.now() - movedAt > STILL_MS);
