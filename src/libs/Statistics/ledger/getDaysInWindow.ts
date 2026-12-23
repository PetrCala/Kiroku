import type {DayNumber, DayRecord, DayWindow, Ledger} from './types';

/** The index of the first record on or after `day`. */
function findIndexFrom(days: readonly DayRecord[], day: DayNumber): number {
  let low = 0;
  let high = days.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (days[middle].day < day) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}

/** The ledger's days inside the window, oldest first. */
function getDaysInWindow(ledger: Ledger, window: DayWindow): DayRecord[] {
  return ledger.days.slice(
    findIndexFrom(ledger.days, window.start),
    findIndexFrom(ledger.days, window.end + 1),
  );
}

export default getDaysInWindow;
