import {useMemo} from 'react';
import {useOnyx} from 'react-native-onyx';
import useDrinkingSessionsFetch from '@hooks/useDrinkingSessionsFetch';
import useFriendPreferences from '@hooks/useFriendPreferences';
import useFriendProfile from '@hooks/useFriendProfile';
import {getFriendFeedItems} from '@libs/SessionFeed';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  Preferences,
  Profile,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/** Where the page found the session. */
type FriendSessionSource = 'feed' | 'calendar';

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
 * - From a link with neither, after a reload for example: the friend's recent
 *   sessions are read as the calendar reads them. A session older than that
 *   window can't be found this way; the page then says it isn't available.
 *
 * The owner's preferences and profile are read again in any case, as the
 * friend's calendar does. A friend who lost access gets no preferences back,
 * and the page then says the session isn't available. Offline, a copy that's
 * already on the device still shows.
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
  const found = feedSession ?? calendarSession;

  // Read the friend's recent sessions only when neither source has this one.
  const {isLoading: isSessionReadLoading} = useDrinkingSessionsFetch(
    found ? '' : ownerID,
  );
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
  if (feedSession) {
    source = 'feed';
  } else if (calendarSession) {
    source = 'calendar';
  }

  return {
    session,
    source,
    preferences,
    profile: userData?.profile,
    isLoading:
      (!found && isSessionReadLoading) ||
      (!preferences && isPreferencesLoading) ||
      (!userData?.profile && isProfileLoading),
  };
}

export default useFriendSession;
export type {FriendSession, FriendSessionSource};
