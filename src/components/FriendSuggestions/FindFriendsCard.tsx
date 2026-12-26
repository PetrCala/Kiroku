import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

type FindFriendsCardProps = {
  onPress: () => void;
};

/** The end of the row of suggestions: the way to the friend search. */
function FindFriendsCard({onPress}: FindFriendsCardProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <View
      style={styles.friendSuggestionsCard}
      testID="friend-suggestions-find-friends">
      <View style={styles.friendSuggestionsPerson}>
        <View
          style={[
            styles.friendSuggestionsPhoto,
            styles.friendSuggestionsSearchIcon,
          ]}>
          <Icon
            src={KirokuIcons.Search}
            width={variables.iconSizeNormal}
            height={variables.iconSizeNormal}
            fill={theme.icon}
          />
        </View>
        <Text style={[styles.mutedTextLabel, styles.textAlignCenter]}>
          {translate('friendSuggestions.findFriendsPrompt')}
        </Text>
      </View>
      <View style={styles.friendSuggestionsAction}>
        <Button
          small
          shouldUseAutoHitSlop
          text={translate('friendSuggestions.findFriends')}
          onPress={onPress}
          testID="friend-suggestions-find-friends-button"
        />
      </View>
    </View>
  );
}

FindFriendsCard.displayName = 'FindFriendsCard';

export default FindFriendsCard;
