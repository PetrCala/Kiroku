/**
 * The hour a person's day starts at (docs/day-boundary.md). Whose hour counts
 * depends on what is asked:
 *
 * - Which day a session is on goes by its owner's, for every reader, so take it
 *   from the owner's preferences: `useDayStartHour(preferences)`.
 * - What day it is now goes by the reader's: `useToday` and `DateUtils.getToday`
 *   already do, and `getOwnDayStartHour` is for code outside components.
 *
 * With `DAY_BOUNDARY` off, and for somebody who hasn't chosen, it's midnight.
 */
import Onyx from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import * as FeatureFlags from './FeatureFlags';

/** Somebody's preferences, as far as their day goes. */
type DayPreferences = Pick<Preferences, 'day_start_hour'> | null | undefined;

const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach(listener => listener());
}

let ownPreferences: OnyxEntry<Preferences>;
Onyx.connectWithoutView({
  key: ONYXKEYS.PREFERENCES,
  callback: value => {
    ownPreferences = value;
    notifyListeners();
  },
});
FeatureFlags.subscribe(notifyListeners);

/**
 * The hour somebody chose, `undefined` while they haven't. Midnight is a choice
 * like any other. Says nothing about the flag.
 */
function getChosenDayStartHour(
  preferences: DayPreferences,
): DayStartHour | undefined {
  const chosen = preferences?.day_start_hour;
  // It comes from the server, and an hour that isn't one would move every day.
  return CONST.DAY_BOUNDARY.HOURS.find(hour => hour === chosen);
}

/** The hour that counts for the owner of `preferences`. */
function resolveDayStartHour(
  preferences: DayPreferences,
  isEnabled: boolean,
): DayStartHour {
  return (
    (isEnabled ? getChosenDayStartHour(preferences) : undefined) ??
    CONST.DAY_BOUNDARY.MIDNIGHT
  );
}

/** `useDayStartHour` for code outside components. */
function getDayStartHour(preferences: DayPreferences): DayStartHour {
  return resolveDayStartHour(
    preferences,
    FeatureFlags.isEnabled('DAY_BOUNDARY'),
  );
}

/** The signed-in user's. */
function getOwnDayStartHour(): DayStartHour {
  return getDayStartHour(ownPreferences);
}

/** Hear about everything that can change `getOwnDayStartHour`. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {
  getChosenDayStartHour,
  getDayStartHour,
  getOwnDayStartHour,
  resolveDayStartHour,
  subscribe,
};
export type {DayPreferences};
