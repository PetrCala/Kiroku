import {getUnitsScaleStep} from '@libs/DataHandling';
import type {UnitsToColors} from '@src/types/onyx/Preferences';
import type {DayRecord, DayStep, StepTotals} from './types';

/** Every step, lightest first. */
const DAY_STEPS = [0, 1, 2, 3, 'blackout'] as const satisfies DayStep[];

type DayFigures = Pick<DayRecord, 'units' | 'isBlackout'>;

/** The day's colour in the calendar, as a step and not a hex value. */
function getDayStep(
  day: DayFigures,
  limits: UnitsToColors | undefined,
): DayStep {
  return day.isBlackout
    ? 'blackout'
    : (getUnitsScaleStep(day.units, limits) as DayStep);
}

/** A session with nothing in it leaves the day alcohol-free. A blackout doesn't. */
function isAlcoholFree(day: DayFigures): boolean {
  return day.units === 0 && !day.isBlackout;
}

function getEmptyStepTotals(): StepTotals {
  return Object.fromEntries(DAY_STEPS.map(step => [step, 0])) as StepTotals;
}

export {DAY_STEPS, getDayStep, getEmptyStepTotals, isAlcoholFree};
