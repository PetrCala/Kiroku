import type {ListRenderItemInfo} from '@shopify/flash-list';
import {useIsFocused} from '@react-navigation/native';
import React, {useCallback, useState} from 'react';
import {useUserData} from '@components/OnyxProvider';
import SessionFeedCard from '@components/SessionFeed/SessionFeedCard';
import useSessionMenu from '@components/SessionMenu/useSessionMenu';
import SearchWindow from '@components/Social/SearchWindow';
import useLocalize from '@hooks/useLocalize';
import useNow from '@hooks/useNow';
import useThemeStyles from '@hooks/useThemeStyles';
import * as ErrorUtils from '@libs/ErrorUtils';
import openOwnSession from '@libs/openOwnSession';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {isSearchQuery} from '@libs/SessionSearch';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import ERRORS from '@src/ERRORS';
import type {Preferences} from '@src/types/onyx';
import type {DateString, UserID} from '@src/types/onyx/OnyxCommon';
import OwnSessionHistory from './OwnSessionHistory';
import OwnSessionSearch from './OwnSessionSearch';
import useOwnSessions from './useOwnSessions';

type OwnSessionListProps = {
  /** The signed-in user */
  userID: UserID;

  preferences: Preferences;

  /** The day to open at, and to come back to after a search */
  day: DateString;

  /** Called once the list is at that day, so it can be shown */
  onReady: () => void;

  /** The day the user has scrolled to */
  onDayChange: (day: DateString) => void;
};

function editSession({sessionId, session}: SessionFeedItem): void {
  DS.navigateToEditSessionScreen(sessionId, session).catch((error: unknown) =>
    ErrorUtils.raiseAppError(ERRORS.SESSION.LOAD_FAILED, error),
  );
}

/**
 * All of the signed-in user's sessions, as the cards of the Home feed, with a
 * search above them (docs/session-feed.md, 9). A day in their calendar opens it
 * at that day.
 */
function OwnSessionList({
  userID,
  preferences,
  day,
  onReady,
  onDayChange,
}: OwnSessionListProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const profile = useUserData()?.[userID]?.profile;
  const now = useNow(useIsFocused());
  const {openMenu, menu} = useSessionMenu();
  const sessions = useOwnSessions(userID);
  const {leavingSessionID, liveSessionID} = sessions;
  const [query, setQuery] = useState('');

  const open = useCallback(
    ({sessionId, session}: SessionFeedItem) =>
      openOwnSession(sessionId, session, liveSessionID),
    [liveSessionID],
  );
  const renderItem = useCallback(
    ({item}: ListRenderItemInfo<SessionFeedItem>) => {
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

  const onVisibleDayChange = useCallback(
    (visibleDay: DateString) => {
      // Home's calendar shows the month the user leaves this list at.
      App.setLastViewedCalendarDate(userID, visibleDay);
      onDayChange(visibleDay);
    },
    [userID, onDayChange],
  );

  return (
    <>
      <SearchWindow
        windowText={translate('ownSessions.search')}
        onSearch={setQuery}
        onResetSearch={() => setQuery('')}
        searchOnTextChange
        style={[styles.ph4, styles.mt0]}
      />
      {isSearchQuery(query) ? (
        <OwnSessionSearch
          sessions={sessions}
          query={query}
          renderItem={renderItem}
        />
      ) : (
        <OwnSessionHistory
          sessions={sessions}
          renderItem={renderItem}
          initialDay={day}
          onReady={onReady}
          onVisibleDayChange={onVisibleDayChange}
        />
      )}
      {menu}
    </>
  );
}

OwnSessionList.displayName = 'OwnSessionList';

export default OwnSessionList;
