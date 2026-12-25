import React, {useMemo} from 'react';
import {FlatList} from 'react-native';
import {getFeedItemKey} from '@components/SessionFeed/feedList';
import useOwnSessionCards from '@hooks/useOwnSessionCards';
import useThemeStyles from '@hooks/useThemeStyles';
import {getOwnFeedItems} from '@libs/SessionFeed';
import type {DrinkingSessionList, Preferences} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type OwnDaySessionsProps = {
  /** The signed-in user */
  userID: UserID;

  /** The sessions of the day */
  sessions: DrinkingSessionList;

  preferences: Preferences;
};

/** A day's sessions as the cards of the Home feed, the latest first. */
function OwnDaySessions({userID, sessions, preferences}: OwnDaySessionsProps) {
  const styles = useThemeStyles();
  const savedItems = useMemo(
    () => getOwnFeedItems(sessions, userID),
    [sessions, userID],
  );
  const {items, renderItem, menu} = useOwnSessionCards(
    savedItems,
    userID,
    preferences,
  );

  return (
    <>
      <FlatList
        data={items}
        keyExtractor={getFeedItemKey}
        renderItem={renderItem}
        contentContainerStyle={styles.ph4}
        testID="own-day-sessions"
      />
      {menu}
    </>
  );
}

OwnDaySessions.displayName = 'OwnDaySessions';

export default OwnDaySessions;
