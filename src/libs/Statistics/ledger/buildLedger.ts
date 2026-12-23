import {resolveLocalParts} from '@libs/Statistics/localParts';
import {toDayNumber} from './dayNumber';
import {getSessionRecord} from './sessionRecord';
import type {RecordOptions} from './sessionRecord';
import type {
  DayNumber,
  DayRecord,
  Ledger,
  LedgerSession,
  SessionRecord,
} from './types';

type LedgerOptions = RecordOptions & {
  /**
   * When the person's first session started, for a device that doesn't hold it
   * yet (`earliest_session_at`). Without it the days before the oldest session
   * held would look like days before the person began to log.
   */
  firstSessionMs?: number;
};

type DraftDay = DayRecord & {sessions: SessionRecord[]};

function compareStarts(a: SessionRecord, b: SessionRecord): number {
  if (a.startMs !== b.startMs) {
    return a.startMs - b.startMs;
  }
  return a.sessionId < b.sessionId ? -1 : 1;
}

function findFirstDay(
  days: readonly DayRecord[],
  {firstSessionMs, timezone}: LedgerOptions,
): DayNumber | undefined {
  const oldest = days.at(0);
  const oldestStart = oldest?.sessions.at(0)?.startMs ?? Infinity;
  // Zero is no date either (see `sessionDay`).
  if (!firstSessionMs || firstSessionMs <= 0 || firstSessionMs >= oldestStart) {
    return oldest?.day;
  }
  const parts = resolveLocalParts(firstSessionMs, timezone);
  const firstDay = parts ? toDayNumber(parts.localDay) : Infinity;
  // The zone of a session that isn't here is unknown, so its day can come out
  // one later than that of the next session.
  return oldest ? Math.min(firstDay, oldest.day) : firstDay;
}

/**
 * One person's sessions, added up by day. Cheap to call again after an edit:
 * every session that didn't change is taken from the cache (`sessionRecord`).
 *
 * @param sessions The person's own sessions by id, or shared documents they
 *   are a member of
 */
function buildLedger(
  sessions: Readonly<Record<string, LedgerSession>> | null | undefined,
  options: LedgerOptions,
): Ledger {
  const byDay = new Map<DayNumber, DraftDay>();
  for (const [sessionId, session] of Object.entries(sessions ?? {})) {
    // Persisted data can hold an empty slot where the type has a session.
    const record = session
      ? getSessionRecord(sessionId, session, options)
      : undefined;
    if (!record) {
      continue;
    }
    const day = byDay.get(record.day);
    if (!day) {
      byDay.set(record.day, {
        day: record.day,
        units: record.units,
        sdu: record.sdu,
        drinks: record.drinks,
        isBlackout: record.isBlackout,
        sessions: [record],
      });
      continue;
    }
    // Added in the order of the map, before the sort below, as the calendar
    // adds them. In another order the last digit of the sum can differ, and a
    // day right at a limit would get another colour than in the calendar.
    day.units += record.units;
    day.sdu += record.sdu;
    day.drinks += record.drinks;
    day.isBlackout = day.isBlackout || record.isBlackout;
    day.sessions.push(record);
  }

  const days = [...byDay.values()].sort((a, b) => a.day - b.day);
  days.forEach(day => day.sessions.sort(compareStarts));
  return {
    personId: options.personId,
    days,
    firstDay: findFirstDay(days, options),
  };
}

export default buildLedger;
export type {LedgerOptions};
