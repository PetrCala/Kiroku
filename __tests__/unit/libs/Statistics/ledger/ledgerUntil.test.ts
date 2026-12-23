/* eslint-disable @typescript-eslint/naming-convention -- the made-up histories are keyed by their days */

import {ledgerUntil, toDayKey, toDayNumber} from '@libs/Statistics/ledger';
import {makeHistory, makeLedger} from '../../../../utils/ledgerSessions';

const TODAY = toDayNumber('2026-12-23');

describe('ledgerUntil', () => {
  it('leaves out what is dated after the day, and keeps the day itself', () => {
    const ledger = makeLedger(
      makeHistory({
        '2026-12-20': 2,
        '2026-12-23': 1,
        '2026-12-24': 4,
        '2027-02-01': 5,
      }),
    );
    const {days, firstDay} = ledgerUntil(ledger, TODAY);
    expect(days.map(({day}) => toDayKey(day))).toEqual([
      '2026-12-20',
      '2026-12-23',
    ]);
    expect(firstDay).toBe(ledger.firstDay);
    // The one it was made from still has them all.
    expect(ledger.days).toHaveLength(4);
  });

  it('is the same ledger when there is nothing to leave out', () => {
    [makeHistory({'2026-12-20': 2, '2026-12-23': 1}), {}].forEach(sessions => {
      const ledger = makeLedger(sessions);
      expect(ledgerUntil(ledger, TODAY)).toBe(ledger);
    });
  });

  it('is that of someone who logged nothing when everything is later', () => {
    const ledger = makeLedger(makeHistory({'2026-12-24': 4}));
    expect(ledgerUntil(ledger, TODAY)).toEqual(makeLedger({}));
    // Also when only the date of that session is known
    const notHeld = makeLedger(
      {},
      {firstSessionMs: Date.parse('2026-12-24T12:00:00Z')},
    );
    expect(ledgerUntil(notHeld, TODAY)).toEqual(makeLedger({}));
  });

  it('keeps the first day of a history that is not on the device', () => {
    const ledger = makeLedger(makeHistory({'2026-12-24': 4}), {
      firstSessionMs: Date.parse('2024-02-01T12:00:00Z'),
    });
    expect(ledgerUntil(ledger, TODAY)).toMatchObject({
      days: [],
      firstDay: toDayNumber('2024-02-01'),
    });
  });
});
