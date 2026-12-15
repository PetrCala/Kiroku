import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';

const ICON_SIZE = 20;

/** Above the user's own sessions while they have no friends in the app. */
function NoFriendsCard() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <View style={styles.sessionFeedNoFriends} testID="session-feed-no-friends">
      <View style={styles.sessionFeedNoFriendsIcon}>
        <Icon
          src={KirokuIcons.AddUser}
          width={ICON_SIZE}
          height={ICON_SIZE}
          fill={theme.icon}
        />
      </View>
      <View style={styles.flex1}>
        <Text style={[styles.textNormal, styles.textStrong]}>
          {translate('homeScreen.feed.noFriends.title')}
        </Text>
        <Text style={[styles.mutedTextLabel, styles.sessionFeedNoFriendsText]}>
          {translate('homeScreen.feed.noFriends.message')}
        </Text>
        <Button
          medium
          style={[styles.mt3, styles.alignSelfStart]}
          text={translate('socialScreen.addFriends')}
          onPress={() =>
            Navigation.navigate(ROUTES.SOCIAL_ADD_FRIENDS.getRoute())
          }
        />
      </View>
    </View>
  );
}

NoFriendsCard.displayName = 'NoFriendsCard';

export default NoFriendsCard;
