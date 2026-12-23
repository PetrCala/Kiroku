import {useFocusEffect} from '@react-navigation/native';
import {useCallback, useMemo, useSyncExternalStore} from 'react';
import {AppState} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import useCachedDrinkingSessions from '@hooks/useCachedDrinkingSessions';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useNetwork from '@hooks/useNetwork';
import useValueWhileFocused from '@hooks/useValueWhileFocused';
import type {WeekStart} from '@libs/Statistics';
import {buildLedger, ledgerUntil, toDayNumber} from '@libs/Statistics/ledger';
import type {DayNumber, DayWindow, Ledger} from '@libs/Statistics/ledger';
import {resolveLocalParts} from '@libs/Statistics/localParts';
import {reconnectApp} from '@userActions/App';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {UnitsToColors} from '@src/types/onyx/Preferences';
import {resolveWeekStart} from './useDrinkEvents';
import useHasAppOpenStalled from './useHasAppOpenStalled';
import useOlderSessions from './useOlderSessions';

/**
 * - `loading`: the sessions or the preferences are still on their way.
 * - `unavailable`: they aren't on the device and nothing is bringing them: it's
 *   offline, or app open failed. An empty ledger must not be read as "nothing
 *   logged".
 * - `ready`: the ledger holds what the device holds (see `isWindowLoaded`).
 */
type LedgerStatus = 'loading' | 'unavailable' | 'ready';

type UseLedgerResult = {
  /**
   * Up to `today`: a session dated later is left out until its day comes, as in
   * the calendar. The same object until a session, the units or the zone change,
   * or until such a day comes.
   */
  ledger: Ledger;

  /** The person's colour limits, as the calendar uses them */
  limits: UnitsToColors | undefined;
  weekStart: WeekStart;

  /**
   * Today in the person's time zone, or the day of a session of today that has
   * a later one in its own zone. Moves on by itself after midnight.
   */
  today: DayNumber;
  status: LedgerStatus;
  isOffline: boolean;

  /** Whether every session the person ever logged is on the device */
  isHistoryComplete: boolean;

  /**
   * Older sessions are missing and nothing is bringing them: the device is
   * offline, or the last read failed. What's here is then all there will be for
   * now, so show it, from `loadedFromDay` on. They're asked for again when the
   * screen gets the focus and when the connection comes back.
   */
  isHistoryStalled: boolean;

  /**
   * The first day the device holds sessions from, while older ones are missing.
   * `undefined` when none are, or when it holds none at all.
   */
  loadedFromDay: DayNumber | undefined;

  /** Whether the totals of this window are final, and not still growing */
  isWindowLoaded: (window: DayWindow) => boolean;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** How far the zone furthest ahead of UTC is ahead of it (Kiritimati). */
const FURTHEST_AHEAD_MS = 14 * 60 * 60 * 1000;

/** Every time zone changes its date on a quarter of an hour of UTC. */
const DAY_CHECK_MS = 15 * 60 * 1000;

function getLocalDay(ms: number, timezone: string): DayNumber {
  const parts = resolveLocalParts(ms, timezone);
  return parts ? toDayNumber(parts.localDay) : NaN;
}

let lastDayRead: {slot: number; timezone: string; day: DayNumber} | undefined;

/**
 * Read on every render, so the day is kept for the quarter of an hour in which
 * it can't change: in a month when the clocks change it takes an `Intl` call.
 */
function readToday(timezone: string): DayNumber {
  const now = Date.now();
  const slot = Math.floor(now / DAY_CHECK_MS);
  if (lastDayRead?.slot !== slot || lastDayRead.timezone !== timezone) {
    lastDayRead = {slot, timezone, day: getLocalDay(now, timezone)};
  }
  return lastDayRead.day;
}

/**
 * Look at the day again on every quarter of an hour, and when the app comes
 * back to the foreground, since timers don't run reliably while it's away. A
 * look that finds the same day renders nothing.
 */
function subscribeToToday(onLook: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const waitForNextSlot = () => {
    timer = setTimeout(
      () => {
        onLook();
        waitForNextSlot();
      },
      DAY_CHECK_MS - (Date.now() % DAY_CHECK_MS),
    );
  };
  waitForNextSlot();
  const subscription = AppState.addEventListener('change', state => {
    if (state === CONST.APP_STATE.ACTIVE) {
      onLook();
    }
  });
  return () => {
    clearTimeout(timer);
    subscription.remove();
  };
}

function useLocalDay(timezone: string): DayNumber {
  return useSyncExternalStore(subscribeToToday, () => readToday(timezone));
}

/**
 * The last day the person has reached. It's a day past `localDay` when a
 * session of today took place in a zone ahead of theirs, where the date had
 * changed already. The session counts there, so without this it would be in the
 * future, outside the current period. One that has ended counts like the
 * running one, or it would drop out of the period the moment it ends.
 */
function getToday(
  ledger: Ledger,
  localDay: DayNumber,
  timezone: string,
): DayNumber {
  // From the end, where only the days still to come are looked at.
  for (let index = ledger.days.length - 1; index >= 0; index--) {
    const {day, sessions} = ledger.days[index];
    if (day <= localDay) {
      break;
    }
    if (
      sessions.some(({startMs}) => getLocalDay(startMs, timezone) <= localDay)
    ) {
      return day;
    }
  }
  return localDay;
}

/**
 * The sessions with the running one as it is in the live buffer, which has
 * every drink the moment it's added. The stored copy only follows later.
 */
function withLiveSession(
  sessions: DrinkingSessionList | undefined,
  live: DrinkingSession | undefined,
): DrinkingSessionList | undefined {
  if (!live?.ongoing || !live.id) {
    return sessions;
  }
  return {...sessions, [live.id]: live};
}

/**
 * The first day from which nothing is missing in the person's own zone, for a
 * map that reaches down to `loadedFrom`. That is the day after when it begins in
 * the middle of one.
 */
function getFirstWholeDay(loadedFrom: number, timezone: string): DayNumber {
  return getLocalDay(loadedFrom - 1, timezone) + 1;
}

/**
 * The same whatever the zone. A session counts on the day of its own zone, and
 * nobody knows that of one that isn't here: ahead of the person's, it can have
 * begun just before `loadedFrom` and still count on that first day.
 */
function getFirstFinalDay(loadedFrom: number): DayNumber {
  return Math.floor((loadedFrom - 1 + FURTHEST_AHEAD_MS) / DAY_MS) + 1;
}

/**
 * The signed-in user's ledger (`@libs/Statistics/ledger`) with what the
 * Statistics screen needs to read it.
 *
 * It's computed while rendering, so the screen never shows a frame without its
 * figures. That is affordable because each session is only read once: a drink
 * added to the running session costs that session and one pass over the rest.
 *
 * Older history than app open brings is read in the background of the whole app
 * (`OwnSessionHistorySync`). Should that read not have come through, this hook
 * asks for the rest itself (`useOlderSessions`), so it needs a screen around it.
 */
function useLedger(): UseLedgerResult {
  const {auth} = useFirebase();
  const userID = auth?.currentUser?.uid;
  const userData = useCurrentUserData();
  const preferences = useCurrentUserPreferences();
  const {isOffline} = useNetwork();
  const [sessionsByUser, sessionsMeta] = useCachedDrinkingSessions();
  const [liveSessionNow] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const [loadedFromByUser] = useOnyx(ONYXKEYS.SESSIONS_LOADED_FROM);
  const [, preferencesMeta] = useOnyx(ONYXKEYS.PREFERENCES);
  const [isLoadingApp] = useOnyx(ONYXKEYS.IS_LOADING_APP);
  const [hasAppOpenAnswered] = useOnyx(ONYXKEYS.USER_DATA_HYDRATED);

  const timezone =
    userData?.timezone?.selected ?? CONST.DEFAULT_TIME_ZONE.selected;
  const localDay = useLocalDay(timezone);
  const drinksToUnits = preferences?.drinks_to_units;
  // Every drink of a running session changes both, and is added on another
  // screen. On the web this one would add up its figures each time behind it.
  const sessions = useValueWhileFocused(
    userID ? sessionsByUser?.[userID] : undefined,
  );
  const liveSession = useValueWhileFocused(liveSessionNow);
  const loadedFrom = userID ? loadedFromByUser?.[userID] : undefined;
  const firstSessionMs = userData?.earliest_session_at;
  const isHistoryComplete =
    loadedFrom === 0 ||
    (loadedFrom !== undefined &&
      firstSessionMs !== undefined &&
      firstSessionMs >= loadedFrom);

  const wholeLedger = useMemo(
    () =>
      buildLedger(withLiveSession(sessions, liveSession), {
        personId: userID ?? '',
        drinksToUnits,
        // Not the user's own zone but the one the calendar falls back to for a
        // session without any, so that both put it on the same day.
        timezone: CONST.DEFAULT_TIME_ZONE.selected,
        // With the whole history here the sessions say it better: the stored
        // date can be that of a session deleted since.
        firstSessionMs: isHistoryComplete ? undefined : firstSessionMs,
      }),
    [
      sessions,
      liveSession,
      userID,
      drinksToUnits,
      isHistoryComplete,
      firstSessionMs,
    ],
  );
  const today = getToday(wholeLedger, localDay, timezone);
  // Here, for the whole screen at once. Some of its figures stop at today and
  // others are sums over a period, and they would disagree about such a session.
  const ledger = useMemo(
    () => ledgerUntil(wholeLedger, today),
    [wholeLedger, today],
  );

  const hasOlderReadFailed = useOlderSessions({
    userID,
    missingBelow: isHistoryComplete ? undefined : loadedFrom,
    isOffline,
  });
  const hasAppOpenStalled = useHasAppOpenStalled(!!isLoadingApp && !isOffline);
  // App open says how far the sessions reach. If it's over and hasn't, it
  // failed, and until the next one nobody can read below that.
  const isReachUnknown =
    loadedFrom === undefined && (isLoadingApp === false || hasAppOpenStalled);

  const heldFromDay =
    loadedFrom === undefined
      ? ledger.days.at(0)?.day
      : getFirstWholeDay(loadedFrom, timezone);
  const loadedFromDay = isHistoryComplete ? undefined : heldFromDay;
  const isWindowLoaded = useCallback(
    (window: DayWindow) =>
      isHistoryComplete ||
      (loadedFrom !== undefined &&
        window.start >= getFirstFinalDay(loadedFrom)),
    [isHistoryComplete, loadedFrom],
  );

  const isReady =
    sessionsMeta.status === 'loaded' && sessions !== undefined && !!preferences;
  // Not before storage has been read: until then it may well have them.
  const isStorageRead =
    sessionsMeta.status === 'loaded' && preferencesMeta.status === 'loaded';
  // Refused, or given up on. An answer that did come is stored in more than one
  // step, so it can be over a moment before everything it brought is here.
  const hasAppOpenFailed =
    hasAppOpenStalled || (isLoadingApp === false && !hasAppOpenAnswered);
  const pendingStatus =
    isStorageRead && (isOffline || hasAppOpenFailed)
      ? 'unavailable'
      : 'loading';

  // Nothing makes up for a failed app open until the app comes back to the
  // foreground. Without it there may be no sessions here at all, or no telling
  // what is missing, so the screen asks for everything once each time it opens.
  const shouldAskAgain =
    hasAppOpenFailed && !isOffline && (!isReady || loadedFrom === undefined);
  useFocusEffect(
    useCallback(() => {
      if (!shouldAskAgain) {
        return;
      }
      reconnectApp();
    }, [shouldAskAgain]),
  );

  return {
    ledger,
    limits: preferences?.units_to_colors,
    weekStart: resolveWeekStart(preferences?.first_day_of_week),
    today,
    status: isReady ? 'ready' : pendingStatus,
    isOffline,
    isHistoryComplete,
    isHistoryStalled:
      !isHistoryComplete && (isOffline || hasOlderReadFailed || isReachUnknown),
    loadedFromDay,
    isWindowLoaded,
  };
}

export default useLedger;
export type {LedgerStatus, UseLedgerResult};
