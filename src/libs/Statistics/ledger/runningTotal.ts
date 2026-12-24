import {countDays} from './dayNumber';
import getDaysInWindow from './getDaysInWindow';
import type {DayWindow, Ledger, RunningPoint} from './types';

/**
 * Units added up day by day, one point for every day of the window. For the
 * current period pass its `elapsed` part, or the line runs on flat into the
 * days to come.
 */
function runningTotal(ledger: Ledger, window: DayWindow): RunningPoint[] {
  const unitsByDay = new Map(
    getDaysInWindow(ledger, window).map(({day, units}) => [day, units]),
  );
  let total = 0;
  return Array.from({length: countDays(window)}, (_, index) => {
    const day = window.start + index;
    total += unitsByDay.get(day) ?? 0;
    return {day, units: total};
  });
}

export default runningTotal;
