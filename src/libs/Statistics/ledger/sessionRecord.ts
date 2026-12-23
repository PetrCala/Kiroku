import {
  entrySdu,
  entryUnits,
  getSessionEntries,
  sumEntryCounts,
  sumEntryUnits,
} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {getSharedEntries} from '@libs/SharedSessionTimeline';
import CONST from '@src/CONST';
import type {SharedSession} from '@src/types/onyx';
import type {DrinkKey} from '@src/types/onyx/Drinks';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {DrinksToUnits} from '@src/types/onyx/Preferences';
import personEntries from './personEntries';
import sessionDay from './sessionDay';
import type {
  DrinkTotal,
  LedgerSession,
  RecordSource,
  SessionRecord,
} from './types';

type RecordOptions = Omit<RecordSource, 'session'>;

/** Only the shared document lists members. A member's own copy doesn't. */
function isSharedDocument(session: LedgerSession): session is SharedSession {
  return 'members' in session;
}

/** The person's drinks in the session, oldest first. */
function getRecordEntries(
  session: LedgerSession,
  personId: UserID,
): readonly SessionEntryWithId[] {
  return isSharedDocument(session)
    ? personEntries(getSharedEntries(session), personId)
    : // Read without an owner, as the calendar reads it, to share its cache.
      getSessionEntries(session);
}

function totalByDrink(
  entries: readonly SessionEntryWithId[],
  drinksToUnits: DrinksToUnits | undefined,
): DrinkTotal[] {
  const totals = new Map<DrinkKey, DrinkTotal>();
  for (const entry of entries) {
    const total = totals.get(entry.key) ?? {
      key: entry.key,
      units: 0,
      drinks: 0,
    };
    total.units += entryUnits(entry, drinksToUnits);
    total.drinks += entry.count;
    totals.set(entry.key, total);
  }
  return [...totals.values()];
}

function buildSessionRecord(
  sessionId: string,
  source: RecordSource,
): SessionRecord | undefined {
  const {session, personId, drinksToUnits, timezone} = source;
  const day = sessionDay(session, timezone);
  if (day === undefined) {
    return undefined;
  }
  const entries = getRecordEntries(session, personId);
  const isShared = isSharedDocument(session);
  return {
    sessionId,
    day,
    startMs: Number(session.start_time),
    // The calendar's own sum, so that both land on the same side of a limit.
    units: sumEntryUnits(entries, drinksToUnits),
    sdu: entries.reduce(
      (sum, entry) => sum + (entrySdu(entry, CONST.DRINK_DEFAULTS) ?? 0),
      0,
    ),
    drinks: sumEntryCounts(entries),
    byDrink: totalByDrink(entries, drinksToUnits),
    isLive:
      isShared ||
      session.ongoing === true ||
      session.type === CONST.SESSION.TYPES.LIVE,
    isBlackout: !isShared && session.blackout === true,
    source,
  };
}

// Onyx hands out a new object whenever a session changes and never changes one
// it has handed out (`SessionEntries` relies on the same). So after an edit
// only that session is read again. By person as well, because the members of a
// shared session are all read from one document.
const cache = new WeakMap<LedgerSession, Map<UserID, SessionRecord>>();

/** `undefined` for a session with no usable start: no day to count it on. */
function getSessionRecord(
  sessionId: string,
  session: LedgerSession,
  options: RecordOptions,
): SessionRecord | undefined {
  const cached = cache.get(session)?.get(options.personId);
  if (
    cached &&
    cached.sessionId === sessionId &&
    cached.source.drinksToUnits === options.drinksToUnits &&
    cached.source.timezone === options.timezone
  ) {
    return cached;
  }
  const record = buildSessionRecord(sessionId, {
    session,
    personId: options.personId,
    drinksToUnits: options.drinksToUnits,
    timezone: options.timezone,
  });
  if (record) {
    const byPerson = cache.get(session) ?? new Map<UserID, SessionRecord>();
    byPerson.set(options.personId, record);
    cache.set(session, byPerson);
  }
  return record;
}

export {getRecordEntries, getSessionRecord};
export type {RecordOptions};
