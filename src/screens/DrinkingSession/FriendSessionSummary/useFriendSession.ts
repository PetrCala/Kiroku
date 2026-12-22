import {useEffect, useMemo, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useFriendPreferences from '@hooks/useFriendPreferences';
import useFriendProfile from '@hooks/useFriendProfile';
import useNetwork from '@hooks/useNetwork';
import {getFriendFeedItems} from '@libs/SessionFeed';
import {fetchFriendSession} from '@userActions/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  Preferences,
  Profile,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** Where the page found the session. */
type FriendSessionSource = 'feed' | 'calendar' | 'server';

/** The server's last answer about one session. */
type ServerAnswer = {
  /** Which session it's about, as `ownerID/sessionId` */
  key: string;

  /** The session, or `null` when it can't be seen */
  session: DrinkingSession | null;
};

type FriendSession = {
  /**
   * The session, without its note: the page has nothing that could show one.
   * `undefined` while it's being looked for, or when it can't be seen.
   */
  session: DrinkingSession | undefined;

  /** Where it was found */
  source: FriendSessionSource | undefined;

  /** The owner's drawing preferences, for the units and the colours */
  preferences: Preferences | undefined;

  /** The owner's profile, for the name and the avatar */
  profile: Profile | undefined;

  /** True while a read that could still bring the session or the preferences is out */
  isLoading: boolean;
};

/**
 * A friend's session for their session page, and what's needed to draw it.
 *
 * - From the feed: the feed holds the session, with its photos signed, and the
 *   owner's profile and drawing preferences came with it.
 * - From the friend's calendar: their recent sessions are in
 *   `cachedDrinkingSessions`, read through the same friend gate.
 * - From the server: the page asks for this one session every time it opens,
 *   and again on reconnecting if it had no answer. A link with neither copy,
 *   after a reload or to an old session, is drawn from that answer. The
 *   answer is kept here, never in `cachedDrinkingSessions`.
 *
 * When the server says the session can't be seen, the page says it isn't
 * available, whatever copy the device holds; the same answer drops the
 * calendar's copy. A read with no answer (offline, failed, malformed) leaves
 * any copy on the device showing.
 *
 * The owner's preferences and profile are read again in any case, as the
 * friend's calendar does. A friend who lost access gets no preferences back,
 * and the page then says the session isn't available.
 */
function useFriendSession(
  ownerID: UserID,
  sessionId: DrinkingSessionId,
): FriendSession {
  const [feed] = useOnyx(ONYXKEYS.SESSION_FEED, {canBeMissing: true});
  const [cachedByUser] = useOnyx(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
    canBeMissing: true,
  });
  const feedSession = useMemo(
    () =>
      getFriendFeedItems(feed, [ownerID]).find(
        item => item.sessionId === sessionId,
      )?.session,
    [feed, ownerID, sessionId],
  );
  const calendarSession = cachedByUser?.[ownerID]?.[sessionId] ?? undefined;

  const key = `${ownerID}/${sessionId}`;
  const [answer, setAnswer] = useState<ServerAnswer>();
  const [settledKey, setSettledKey] = useState<string>();
  const [reconnects, setReconnects] = useState(0);
  // Ask again on reconnecting only when the server hasn't answered yet.
  useNetwork({
    onReconnect: () => {
      if (answer?.key !== key) {
        setReconnects(count => count + 1);
      }
    },
  });

  useEffect(() => {
    let isCurrent = true;
    fetchFriendSession(ownerID, sessionId)
      .then(result => {
        if (isCurrent && result !== undefined) {
          setAnswer({key, session: result});
        }
      })
      .finally(() => {
        if (isCurrent) {
          setSettledKey(key);
        }
      });
    return () => {
      isCurrent = false;
    };
  }, [ownerID, sessionId, key, reconnects]);

  const serverAnswer = answer?.key === key ? answer : undefined;
  const isRefused = serverAnswer?.session === null;
  const serverSession = serverAnswer?.session ?? undefined;
  const found = isRefused
    ? undefined
    : (feedSession ?? calendarSession ?? serverSession);
  const isSessionReadLoading = !isRefused && !found && settledKey !== key;
  const {preferences, isLoading: isPreferencesLoading} =
    useFriendPreferences(ownerID);
  const {userData, isLoading: isProfileLoading} = useFriendProfile(ownerID);

  const session = useMemo(() => {
    if (!found) {
      return undefined;
    }
    // A friend's record shouldn't hold a note, and the page wouldn't show
    // one, but nothing downstream gets the chance.
    const withoutNote: DrinkingSession = {...found};
    delete withoutNote.note;
    return withoutNote;
  }, [found]);

  let source: FriendSessionSource | undefined;
  if (found && feedSession) {
    source = 'feed';
  } else if (found && calendarSession) {
    source = 'calendar';
  } else if (found) {
    source = 'server';
  }

  return {
    session,
    source,
    preferences,
    profile: userData?.profile,
    isLoading:
      isSessionReadLoading ||
      (!preferences && isPreferencesLoading) ||
      (!userData?.profile && isProfileLoading),
  };
}

export default useFriendSession;
export type {FriendSession, FriendSessionSource};
