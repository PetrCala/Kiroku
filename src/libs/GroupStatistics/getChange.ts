import type {Change} from '@libs/Statistics/ledger';
import type {CardFigure} from './types';
import {removeNoise} from './windowFigures';

/** A change in units smaller than either of these is "about the same". */
const SAME_UNITS = 1;
const SAME_PART = 0.1;

/** Figures are shown with one decimal, so a smaller change can't be seen. */
const SMALLEST_SHOWN = 0.05;

/**
 * What changed between two figures, by the rules of Statistics
 * (`compareWindows`): only units can be about the same. Days and sessions are
 * whole numbers, so every change in them is named.
 */
function getChange(figure: CardFigure, now: number, before: number): Change {
  const difference = removeNoise(now - before);
  const smallestNamed =
    figure === 'units'
      ? removeNoise(Math.max(SAME_UNITS, before * SAME_PART))
      : SMALLEST_SHOWN;
  if (Math.abs(difference) < smallestNamed) {
    return {difference, trend: 'same'};
  }
  return {difference, trend: difference > 0 ? 'more' : 'fewer'};
}

export default getChange;
