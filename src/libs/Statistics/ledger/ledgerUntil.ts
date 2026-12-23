import getDaysInWindow from './getDaysInWindow';
import type {DayNumber, Ledger} from './types';

/**
 * The ledger as it is at the end of `lastDay`, without the sessions dated after
 * it. A person who has no others is one who hasn't logged anything yet.
 *
 * It's the same object when there's nothing to leave out, which is nearly
 * always.
 */
function ledgerUntil(ledger: Ledger, lastDay: DayNumber): Ledger {
  const isLater = (day: DayNumber | undefined) =>
    day !== undefined && day > lastDay;
  if (!isLater(ledger.days.at(-1)?.day) && !isLater(ledger.firstDay)) {
    return ledger;
  }
  return {
    ...ledger,
    days: getDaysInWindow(ledger, {start: -Infinity, end: lastDay}),
    firstDay: isLater(ledger.firstDay) ? undefined : ledger.firstDay,
  };
}

export default ledgerUntil;
