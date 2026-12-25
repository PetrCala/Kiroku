import React, {useCallback, useState} from 'react';
import SearchWindow from '@components/Social/SearchWindow';
import SwipeBackGestureDetector from '@components/SwipeBackGestureDetector';
import useLocalize from '@hooks/useLocalize';
import useOwnSessionCards from '@hooks/useOwnSessionCards';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import {isSearchQuery} from '@libs/SessionSearch';
import * as App from '@userActions/App';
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
  const {items: savedItems, ...pages} = useOwnSessions(userID);
  const {items, renderItem, menu} = useOwnSessionCards(
    savedItems,
    userID,
    preferences,
  );
  const sessions = {items, ...pages};
  const [query, setQuery] = useState('');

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
      <SwipeBackGestureDetector onSwipeBack={Navigation.goBack}>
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
      </SwipeBackGestureDetector>
      {menu}
    </>
  );
}

OwnSessionList.displayName = 'OwnSessionList';

export default OwnSessionList;
