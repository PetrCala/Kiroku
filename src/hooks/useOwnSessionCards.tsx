import {useIsFocused} from '@react-navigation/native';
import React, {useCallback, useMemo} from 'react';
import type {ReactElement, ReactNode} from 'react';
import {useOnyx} from 'react-native-onyx';
import {useUserData} from '@components/OnyxProvider';
import SessionFeedCard from '@components/SessionFeed/SessionFeedCard';
import useSessionMenu from '@components/SessionMenu/useSessionMenu';
import * as ErrorUtils from '@libs/ErrorUtils';
import openOwnSession from '@libs/openOwnSession';
import type {SessionFeedItem} from '@libs/SessionFeed';
import * as DS from '@userActions/DrinkingSession';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import useIsLeavingSession from './useIsLeavingSession';
import useNow from './useNow';

type OwnSessionCards = {
  /** The sessions as their cards show them */
  items: SessionFeedItem[];

  /** The card of one of those */
  renderItem: (info: {item: SessionFeedItem}) => ReactElement;

  /** What's behind the "..." on the cards, to render next to them */
  menu: ReactNode;
};

function editSession({sessionId, session}: SessionFeedItem): void {
  DS.navigateToEditSessionScreen(sessionId, session).catch((error: unknown) =>
    ErrorUtils.raiseAppError(ERRORS.SESSION.LOAD_FAILED, error),
  );
}

/**
 * The signed-in user's own sessions as the cards of the Home feed, for a list
 * that isn't the feed (docs/session-feed.md, 9). They say which day they were,
 * a tap opens a session, and a long press or the menu changes it.
 */
function useOwnSessionCards(
  sessions: SessionFeedItem[],
  userID: UserID,
  preferences: Preferences,
): OwnSessionCards {
  const profile = useUserData()?.[userID]?.profile;
  const now = useNow(useIsFocused());
  const {openMenu, menu} = useSessionMenu();
  const [live] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const liveSessionID = live?.ongoing ? live.id : undefined;

  // The shared session the user has just left, until the server confirms it. It
  // reads as over here, but it isn't settled yet, so nothing should change it.
  const runningSessionID = sessions.find(
    ({session}) => session.ongoing,
  )?.sessionId;
  const isLeaving = useIsLeavingSession(runningSessionID);
  const leavingSessionID = isLeaving ? runningSessionID : undefined;
  const items = useMemo(
    () =>
      leavingSessionID
        ? sessions.map(item =>
            item.sessionId === leavingSessionID
              ? {...item, session: {...item.session, ongoing: false}}
              : item,
          )
        : sessions,
    [sessions, leavingSessionID],
  );

  const open = useCallback(
    ({sessionId, session}: SessionFeedItem) =>
      openOwnSession(sessionId, session, liveSessionID),
    [liveSessionID],
  );
  const renderItem = useCallback(
    ({item}: {item: SessionFeedItem}) => {
      // A session that isn't over is ended on its own screen, which a tap
      // opens. Any other can be edited or deleted from here.
      const isOpen =
        !!item.session.ongoing || item.sessionId === leavingSessionID;
      return (
        <SessionFeedCard
          item={item}
          profile={profile}
          preferences={preferences}
          now={now}
          isDated
          onOpen={open}
          onOpenMenu={isOpen ? undefined : openMenu}
          onLongPress={isOpen ? undefined : editSession}
        />
      );
    },
    [profile, preferences, now, leavingSessionID, open, openMenu],
  );

  return {items, renderItem, menu};
}

export default useOwnSessionCards;
export type {OwnSessionCards};
