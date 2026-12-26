import React from 'react';
import {View} from 'react-native';
import useFriendSuggestions from '@hooks/useFriendSuggestions';
import useThemeStyles from '@hooks/useThemeStyles';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import FriendSuggestionsRow from './FriendSuggestionsRow';

type FriendSuggestionsSectionProps = {
  /** The signed-in user */
  userID: UserID;

  /** Whether Home has a place for the row now */
  isAllowed: boolean;
};

/**
 * The row of suggestions under the calendar, for a Home without the feed. In the
 * feed it's a row of the list (`SessionFeed`). Here it counts as seen whenever
 * it's drawn while Home is in front: a plain scroll doesn't tell what's in view.
 */
function FriendSuggestionsSection({
  userID,
  isAllowed,
}: FriendSuggestionsSectionProps) {
  const styles = useThemeStyles();
  const {people, getOffset, onScrolled, onUse} = useFriendSuggestions(
    userID,
    isAllowed,
    true,
  );
  if (people.length === 0) {
    return null;
  }
  return (
    <View style={styles.friendSuggestionsSection}>
      <FriendSuggestionsRow
        people={people}
        getOffset={getOffset}
        onScrolled={onScrolled}
        onUse={onUse}
      />
    </View>
  );
}

FriendSuggestionsSection.displayName = 'FriendSuggestionsSection';

export default FriendSuggestionsSection;
