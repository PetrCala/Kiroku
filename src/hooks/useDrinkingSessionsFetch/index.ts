import * as DrinkingSession from '@libs/actions/DrinkingSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionList} from '@src/types/onyx';
import type Response from '@src/types/onyx/Response';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useCachedDrinkingSessions from '@hooks/useCachedDrinkingSessions';
import useHasReadOnyx from '@hooks/useHasReadOnyx';
import useIsFriend from '@hooks/useIsFriend';
import useNetwork from '@hooks/useNetwork';
import {useFirebase} from '@context/global/FirebaseContext';
import * as SessionWindow from '@libs/SessionWindow';
import getFriendReadStatus from '@libs/getFriendReadStatus';
import type {
  FriendReadStatus,
  SettledFriendRead,
} from '@libs/getFriendReadStatus';

/** Own-window reads in flight, shared by every screen asking for the same one. */
const pendingOwnReads = new Map<string, Promise<void | Response>>();

/**
 * Read a user's sessions from `from` on. Never rejects.
 *
 * Several screens can ask for the signed-in user's window at once (Home under
 * the full calendar, say), so one request serves them all. `loadedFrom` is part
 * of the key so that a read started before the map was replaced is not taken
 * for one that will restore it.
 */
function readSessionsWindow(
  userID: UserID,
  from: number,
  isSelf: boolean,
  loadedFrom: number | undefined,
): Promise<void | Response> {
  const key = `${userID}:${from}:${loadedFrom}`;
  const pending = isSelf ? pendingOwnReads.get(key) : undefined;
  if (pending) {
    return pending;
  }
  // A block-gated / privacy-denied read rejects with a non-2xx (it bypasses
  // SaveResponseInOnyx, so failureData never runs). Swallow it: the calendar
  // should resolve to a clean empty state (the server evicts the cached key on
  // deny, #786), never throw an unhandled rejection.
  // An own read stops where the map already reaches, so its answer cannot undo
  // a session write made while it is in flight (Kiroku#1917).
  const read = (
    isSelf
      ? DrinkingSession.openOwnDrinkingSessions(userID, from)
      : DrinkingSession.openFriendDrinkingSessions(userID, from)
  ).catch(() => undefined);
  if (isSelf) {
    pendingOwnReads.set(key, read);
    read.finally(() => pendingOwnReads.delete(key));
  }
  return read;
}

type UseDrinkingSessionsFetchReturn = {
  /** Last-good snapshot of the windowed session list. Stays populated across
   *  widen re-fetches so the calendar doesn't blank out during the round trip.
   *  `undefined` once the server denies/evicts access (see below). */
  data: DrinkingSessionList | undefined;
  /** True only on the initial fetch. Later widens swap `data` on resolve
   *  without flipping this back to true. Consumers should NOT show a full
   *  loading state on widens. */
  isLoading: boolean;
  /** True while a wider-window re-fetch is in flight (user scrolled the
   *  calendar past the loaded edge). For somebody else's sessions it's true from
   *  the very render that widens the window. Cleared when the read resolves. */
  isFetchingOlderMonths: boolean;
  /** For somebody else's sessions, how the latest read went. The server sends a
   *  friend's sessions even when there are none, as an empty list. So without
   *  `data` they aren't here yet (`reading`), couldn't be read (`failed`), or
   *  are kept back (`answered`), and it's never known that there are none.
   *  `undefined` for the signed-in user, whose sessions come with app open. */
  readStatus: FriendReadStatus | undefined;
  /** Reads somebody else's sessions again. */
  retry: () => void;
};

/**
 * Windowed read of a target user's drinking sessions through the
 * privacy-enforced `GET /v1/users/:uid/sessions` API, previously a direct
 * Firebase RTDB `get()` of `user_drinking_sessions/$uid`.
 *
 * The server windows by `start_time` to the most recent
 * `CONST.SESSIONS_INITIAL_FETCH_MONTHS` months (or wider if the calendar has
 * scrolled back, persisted per-UID in
 * `${COLLECTION.SESSIONS_CALENDAR_MONTHS_BY_USER_ID}${userID}`), each of them in
 * full (`SessionWindow.getWindowFrom`), AND enforces the
 * friends + visibility check that used to live only in the RTDB security rules
 * (which the admin SDK bypasses). The windowed map is delivered as onyxData into
 * `cachedDrinkingSessions[userID]`, which this hook reads back via Onyx.
 *
 * When the server denies/hides the data it evicts that key (Kiroku #786), so
 * `data` becomes `undefined` the instant a viewer loses access: the UI can no
 * longer show sessions it cached while previously allowed.
 *
 * A single session that somebody else has deleted or made private goes with
 * the next answer: it takes out of their map what it no longer carries from the
 * window (`GoneSessions`).
 *
 * When the calendar widens (via `loadUpTo` of `useLazyMarkedDates`) the Onyx
 * depth bumps and this hook re-issues the read with an earlier `from`. A request
 * token guards the loading flags so a stale in-flight widen does not clear them
 * early. An empty `userID` (the self branch of screens that show both) is a
 * no-op.
 *
 * The read is also issued again when the person becomes a friend or stops being
 * one, because the server's answer changes with that.
 */
function useDrinkingSessionsFetch(
  userID: UserID,
): UseDrinkingSessionsFetchReturn {
  // The signed-in user's ID empties while signing out, and Onyx throws when a
  // key goes from a member of a collection to the collection itself.
  const monthsKey =
    `${ONYXKEYS.COLLECTION.SESSIONS_CALENDAR_MONTHS_BY_USER_ID}${userID || 'none'}` as const;
  const [monthsLoaded, monthsLoadedMeta] = useOnyx(monthsKey);
  // The API delivers the windowed sessions into cachedDrinkingSessions[userID];
  // reading them back here means eviction-on-deny (#786) flows straight to the
  // UI without any local bookkeeping.
  const [cachedDrinkingSessions] = useCachedDrinkingSessions();
  const data = userID ? cachedDrinkingSessions?.[userID] : undefined;

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isFetchingOlderMonths, setIsFetchingOlderMonths] =
    useState<boolean>(false);
  // The signed-in user's own sessions arrive windowed with app open and are
  // widened through this same hook, only past what the map already reaches
  // (`SessionWindow`). Subscribing to that floor re-runs the read below when a
  // later snapshot replaces the map with a shallower one. A friend's window is
  // always re-read: it is not replaced at boot and a revisit should refresh it.
  const {auth} = useFirebase();
  const isSelf = !!userID && auth?.currentUser?.uid === userID;
  const [loadedFromByUser, loadedFromMeta] = useOnyx(
    ONYXKEYS.SESSIONS_LOADED_FROM,
  );
  const loadedFrom = isSelf ? loadedFromByUser?.[userID] : undefined;
  // `status` is there a render earlier. But on the web another tab's launch
  // forgets the depths (`resetCalendarStateForColdLaunch`), and it then says
  // `loading` for good to whatever opens next in this one.
  const hasReadDepth = useHasReadOnyx(
    useMemo(() => [monthsKey, ONYXKEYS.SESSIONS_LOADED_FROM], [monthsKey]),
  );
  const isDepthReady =
    hasReadDepth ||
    (monthsLoadedMeta.status === 'loaded' &&
      loadedFromMeta.status === 'loaded');
  const prevSessionsMonthsBackRef = useRef<number | null>(null);
  const isFriend = useIsFriend(userID);
  const [settledRead, setSettledRead] = useState<
    (SettledFriendRead & {monthsBack: number}) | null
  >(null);
  const [attempt, setAttempt] = useState(0);

  // Latest-wins request token. Bumped before each fetch; on resolve we ignore
  // the result unless its token still matches `currentTokenRef.current`, so a
  // stale wider/narrower round-trip can't clear the loading flags out of turn.
  const currentTokenRef = useRef(0);
  const hasResolvedInitialRef = useRef(false);

  const sessionsMonthsBack = Math.max(
    CONST.SESSIONS_INITIAL_FETCH_MONTHS,
    monthsLoaded ?? 0,
  );

  useEffect(() => {
    // Skip until prerequisites are in place. `isLoading` stays `true`,
    // ProfileScreen mounts after auth so `userID` is always set in practice,
    // and Onyx hydration is fast. Wait for the saved depth to hydrate so we
    // don't fetch the default 3 months and then immediately re-fetch wider.
    if (!userID || !isDepthReady) {
      return;
    }

    const token = ++currentTokenRef.current;
    const prev = prevSessionsMonthsBackRef.current;
    const isWiden = prev !== null && sessionsMonthsBack > prev;
    prevSessionsMonthsBackRef.current = sessionsMonthsBack;
    const from = SessionWindow.getWindowFrom(sessionsMonthsBack);

    const finalize = (response?: void | Response) => {
      if (token !== currentTokenRef.current) {
        return;
      }
      if (!isSelf) {
        // A read that fails resolves too, only without the server's answer.
        const isAnswered = response?.jsonCode === 200;
        setSettledRead({
          userID,
          isFriend,
          attempt,
          isAnswered,
          monthsBack: sessionsMonthsBack,
        });
      }
      if (!hasResolvedInitialRef.current) {
        hasResolvedInitialRef.current = true;
        setIsLoading(false);
      }
      setIsFetchingOlderMonths(false);
    };

    if (isSelf && !SessionWindow.needsOwnSessionsRead(from, loadedFrom)) {
      // Already on the device, or on its way with app open.
      finalize();
      return;
    }

    // For self this is always a read of older months, even on the first mount.
    if (isSelf || isWiden) {
      setIsFetchingOlderMonths(true);
    }
    readSessionsWindow(userID, from, isSelf, loadedFrom).then(finalize);
  }, [
    userID,
    isSelf,
    isFriend,
    attempt,
    sessionsMonthsBack,
    loadedFrom,
    isDepthReady,
  ]);

  // Re-issue the windowed read when connectivity resumes.
  // The window reads go through `makeRequestWithSideEffects`,
  // which DISCARDS a read while offline instead of queueing it (unlike
  // `API.write`), and the effect above only re-runs when `userID` /
  // `sessionsMonthsBack` change, so an offline mount leaves the calendar empty
  // even after going back online. Re-fetch the SAME window. Somebody else's goes
  // through the effect, for `readStatus`. An own one needs no bookkeeping: the
  // read carries no optimistic data and just refreshes
  // `cachedDrinkingSessions[userID]` in place when it lands.
  const retry = () => setAttempt(count => count + 1);
  useNetwork({
    onReconnect: () => {
      if (!userID || !isDepthReady) {
        return;
      }
      if (!isSelf) {
        retry();
        return;
      }
      const from = SessionWindow.getWindowFrom(sessionsMonthsBack);
      // Own months that did arrive are kept by the reconnect itself.
      if (!SessionWindow.needsOwnSessionsRead(from, loadedFrom)) {
        return;
      }
      readSessionsWindow(userID, from, isSelf, loadedFrom);
    },
  });

  const readStatus = isSelf
    ? undefined
    : getFriendReadStatus(settledRead, {userID, isFriend, attempt});

  // The effect sets its flag a render too late, and in between the calendar would
  // take the wider window for one that's been read.
  const isWiderThanSettled =
    !isSelf &&
    settledRead?.userID === userID &&
    sessionsMonthsBack > settledRead.monthsBack;

  return {
    data,
    isLoading,
    isFetchingOlderMonths: isFetchingOlderMonths || isWiderThanSettled,
    readStatus,
    retry,
  };
}

export default useDrinkingSessionsFetch;
