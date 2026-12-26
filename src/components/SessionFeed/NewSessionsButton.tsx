import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {useUserData} from '@components/OnyxProvider';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {NewFeedItems} from '@libs/SessionFeed';
import SessionFeedFloatingButton from './SessionFeedFloatingButton';

const MAX_FACES = 3;
const ARROW_SIZE = 12;

type NewSessionsButtonProps = {
  newItems: NewFeedItems;

  /** Whether it shows. It fades, so it stays mounted while it doesn't. */
  isVisible: boolean;

  /** How far above the bottom of Home it sits */
  bottom: number;

  onPress: () => void;
};

/**
 * "3 new from friends", over the bottom left of Home while the feed is still
 * below the screen (docs/session-feed.md, 8.2). Tapping it goes there.
 */
function NewSessionsButton({
  newItems,
  isVisible,
  bottom,
  onPress,
}: NewSessionsButtonProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const userDataList = useUserData();
  const {count, isWholePage, ownerIDs} = newItems;
  const label = translate('homeScreen.feed.newItemsFromFriends', {
    count,
    isWholePage,
  });

  return (
    <SessionFeedFloatingButton
      accessibilityLabel={label}
      isVisible={isVisible}
      bottom={bottom}
      onPress={onPress}
      style={styles.sessionFeedNewButton}
      testID="session-feed-new-button">
      <View style={styles.flexRow}>
        {ownerIDs.slice(0, MAX_FACES).map((ownerID, index) => (
          <View
            key={ownerID}
            style={[
              styles.sessionFeedNewButtonFace,
              index > 0 && styles.sessionFeedNewButtonFaceBehind,
            ]}>
            <ProfileImage
              photoUrl={userDataList?.[ownerID]?.profile?.photo_url}
              style={styles.avatarSmaller}
            />
          </View>
        ))}
      </View>
      <Text
        style={[styles.textLabel, styles.textStrong, styles.flexShrink1]}
        numberOfLines={1}>
        {label}
      </Text>
      <Icon
        src={KirokuIcons.DownArrow}
        width={ARROW_SIZE}
        height={ARROW_SIZE}
        fill={theme.icon}
      />
    </SessionFeedFloatingButton>
  );
}

NewSessionsButton.displayName = 'NewSessionsButton';

export default NewSessionsButton;
