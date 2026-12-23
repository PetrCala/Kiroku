import {entryUnits} from '@libs/SessionEntries';
import getDaysInWindow from './getDaysInWindow';
import readLocalParts from './readLocalParts';
import {getRecordEntries} from './sessionRecord';
import type {
  DayWindow,
  HoursOfDay,
  HourTotal,
  Ledger,
  SessionRecord,
} from './types';

const NOON = 12;
const HOURS_PER_DAY = 24;

/**
 * How far from its session's start a drink's time is believed. Later ones were
 * mostly added to a session that was left running overnight.
 */
const MAX_DISTANCE_MS = 12 * 60 * 60 * 1000;

// Kept per record, which lives as long as its session doesn't change: in a
// month when the clocks change every drink costs an `Intl` call, and going
// back and forth between periods asks for the same sessions again and again.
const cache = new WeakMap<SessionRecord, readonly HourTotal[]>();

function getSessionHours(record: SessionRecord): readonly HourTotal[] {
  const cached = cache.get(record);
  if (cached) {
    return cached;
  }
  const {session, personId, drinksToUnits, timezone} = record.source;
  const hours: HourTotal[] = [];
  getRecordEntries(session, personId).forEach(entry => {
    // On either side: a drink added for a little before the start is as real.
    if (Math.abs(entry.ts - record.startMs) > MAX_DISTANCE_MS) {
      return;
    }
    const parts = readLocalParts(session, entry.ts, timezone);
    if (!parts) {
      return;
    }
    hours.push({
      hour: parts.localHour,
      units: entryUnits(entry, drinksToUnits),
      drinks: entry.count,
    });
  });
  cache.set(record, hours);
  return hours;
}

/**
 * When in the day the person drank, from live sessions only: drinks added
 * afterwards carry no real time. Not part of the summary, because it's the one
 * figure that has to go back to the single drinks.
 */
function hoursOfDay(ledger: Ledger, window: DayWindow): HoursOfDay {
  const hours: HourTotal[] = Array.from(
    {length: HOURS_PER_DAY},
    (_, index) => ({
      hour: (NOON + index) % HOURS_PER_DAY,
      units: 0,
      drinks: 0,
    }),
  );
  let sessions = 0;
  getDaysInWindow(ledger, window).forEach(day => {
    day.sessions.forEach(record => {
      const sessionHours = record.isLive ? getSessionHours(record) : [];
      if (sessionHours.length === 0) {
        return;
      }
      sessions += 1;
      sessionHours.forEach(({hour, units, drinks}) => {
        const total = hours[(hour - NOON + HOURS_PER_DAY) % HOURS_PER_DAY];
        total.units += units;
        total.drinks += drinks;
      });
    });
  });
  return {hours, sessions};
}

export default hoursOfDay;
