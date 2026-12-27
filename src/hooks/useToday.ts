import {useSyncExternalStore} from 'react';
import {dateStringToDate} from '@libs/DataHandling';
import * as DayBoundary from '@libs/DayBoundary';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import Visibility from '@libs/Visibility';
import {getDay, getStartOfDay, shiftDay} from '@libs/ZonedTime';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';

type KnownDay = {
  today: Timestamp;
  from: Timestamp;
  until: Timestamp;
  dayStartHour: DayStartHour;
};

/** The last look at the clock, which holds from one day start to the next. */
let known: KnownDay | undefined;

const listeners = new Set<() => void>();
let stopWatching: (() => void) | undefined;

/**
 * Asks `Intl` for the timezone and never `Date` for the day: on a phone that
 * lands in another country, `Date` can stay on the clock from launch until the
 * app is started again.
 */
function lookAtClock(now: Timestamp, dayStartHour: DayStartHour): KnownDay {
  const timezone = getDeviceTimezone();
  const day = getDay(now, timezone, dayStartHour);
  return {
    today: dateStringToDate(day).getTime(),
    from: getStartOfDay(day, timezone, dayStartHour),
    until: getStartOfDay(shiftDay(day, 1), timezone, dayStartHour),
    dayStartHour,
  };
}

function getKnown(): KnownDay {
  const now = Date.now();
  const dayStartHour = DayBoundary.getOwnDayStartHour();
  if (
    !known ||
    now < known.from ||
    now >= known.until ||
    dayStartHour !== known.dayStartHour
  ) {
    known = lookAtClock(now, dayStartHour);
  }
  return known;
}

function getToday(): Timestamp {
  return getKnown().today;
}

/**
 * Look again when the next day starts, when the user moves the hour it starts
 * at, and whenever the app comes to the front or leaves it: a timer doesn't run
 * reliably while the phone sleeps.
 */
function watch(): () => void {
  let nextDay: ReturnType<typeof setTimeout>;
  let watchedHour: DayStartHour;
  const waitForNextDay = () => {
    clearTimeout(nextDay);
    const {until, dayStartHour} = getKnown();
    watchedHour = dayStartHour;
    nextDay = setTimeout(look, until - Date.now());
  };
  function look() {
    known = undefined;
    waitForNextDay();
    listeners.forEach(listener => listener());
  }
  waitForNextDay();
  const stopWatchingApp = Visibility.onVisibilityChange(look);
  const stopWatchingHour = DayBoundary.subscribe(() => {
    if (watchedHour !== DayBoundary.getOwnDayStartHour()) {
      look();
    }
  });
  return () => {
    clearTimeout(nextDay);
    stopWatchingApp();
    stopWatchingHour();
    known = undefined;
  };
}

/** Every screen shares one watch: a feed can hold dozens of cards. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  stopWatching ??= watch();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stopWatching?.();
      stopWatching = undefined;
    }
  };
}

/**
 * Today where the device is, as a `Date` stands for a day: its noon (see
 * `dateStringToDate`). Before the hour the user's day starts at it's still
 * yesterday's date (`docs/day-boundary.md`). It renders again only when the day
 * changes. For a time that moves with the minutes see `useNow`.
 */
function useToday(): Timestamp {
  return useSyncExternalStore(subscribe, getToday);
}

export default useToday;
