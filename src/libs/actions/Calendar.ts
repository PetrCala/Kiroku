import ONYXKEYS from '@src/ONYXKEYS';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import Onyx from 'react-native-onyx';

/**
 * Persist how many months back the sessions calendar has been scrolled for a
 * given user. The value is read by the Firebase session listener (auth user)
 * and the friend-profile fetcher to size their `start_time` window.
 */
function setSessionsCalendarMonthsLoadedForUser(
  userID: UserID,
  monthsLoaded: number,
): void {
  Onyx.merge(
    `${ONYXKEYS.COLLECTION.SESSIONS_CALENDAR_MONTHS_BY_USER_ID}${userID}`,
    monthsLoaded,
  );
}

/**
 * Clear every user's persisted calendar depth. It drives network reads
 * (`useDrinkingSessionsFetch`), so a depth left over from one visit to the full
 * calendar or to Statistics "All" would re-read the whole history on every
 * launch after it.
 *
 * The members are read through a one-off subscription, which waits for Onyx to
 * initialize and calls back even when there are none.
 */
function forgetSessionsCalendarDepths(): void {
  const connection = Onyx.connectWithoutView({
    key: ONYXKEYS.COLLECTION.SESSIONS_CALENDAR_MONTHS_BY_USER_ID,
    waitForCollectionCallback: true,
    callback: depths => {
      Onyx.disconnect(connection);
      Object.keys(depths ?? {}).forEach(key => {
        Onyx.merge(
          key as `${typeof ONYXKEYS.COLLECTION.SESSIONS_CALENDAR_MONTHS_BY_USER_ID}${string}`,
          null,
        );
      });
    },
  });
}

/**
 * Reset the calendar's cross-screen sync state on a cold launch so the home and
 * profile calendars always open on the current month, regardless of where the
 * user was when they last closed the app.
 *
 * Why `Onyx.merge(key, null)` and not `Onyx.init`'s `initialKeyStates` or
 * `Onyx.set`: Onyx drops null defaults during hydration
 * (`shouldRemoveNestedNulls`), so a value persisted from a previous session
 * survives `initialKeyStates: null`. `Onyx.set(key, null)` also no-ops here, it
 * early-returns on the empty pre-hydration cache. `Onyx.merge` reads the stored
 * value first, then removes it (delete + broadcast). Called from `setup` before
 * the React tree mounts, so the value is cleared before any screen subscribes
 * (no month "flip").
 */
function resetCalendarStateForColdLaunch(): void {
  Onyx.merge(ONYXKEYS.NVP_LAST_VIEWED_CALENDAR_DATE, null);
  Onyx.merge(ONYXKEYS.SESSIONS_CALENDAR_MONTHS_LOADED, null);
  forgetSessionsCalendarDepths();
  // `SESSIONS_LOADED_FROM` is NOT cleared here. It describes the sessions the
  // device holds, and those are kept across launches with it; whether they
  // still count is decided when app open answers (`SessionWindow`).
}

export {
  setSessionsCalendarMonthsLoadedForUser,
  resetCalendarStateForColdLaunch,
};
