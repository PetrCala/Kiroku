import React, {useEffect} from 'react';
import {View} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {useUserData} from '@components/OnyxProvider';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {NewFeedItems} from '@libs/SessionFeed';
import CONST from '@src/CONST';

const MAX_FACES = 3;
const ARROW_SIZE = 12;
const FADE_DURATION = 200;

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
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const userDataList = useUserData();
  const {count, isWholePage, ownerIDs} = newItems;

  const opacity = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({opacity: opacity.get()}));
  useEffect(() => {
    opacity.set(withTiming(isVisible ? 1 : 0, {duration: FADE_DURATION}));
  }, [isVisible, opacity]);

  return (
    <Animated.View
      style={[
        styles.sessionFeedNewButtonContainer,
        StyleUtils.getBottom(bottom),
        // Beside the button the list stays touchable, and all of it once the
        // button has faded out.
        styles.sessionFeedNewButtonTouches(isVisible),
        animatedStyle,
      ]}
      accessibilityElementsHidden={!isVisible}
      importantForAccessibility={isVisible ? 'auto' : 'no-hide-descendants'}
      aria-hidden={!isVisible}>
      <PressableWithFeedback
        accessibilityLabel={translate('homeScreen.feed.newItemsFromFriends', {
          count,
          isWholePage,
        })}
        accessibilityRole={CONST.ROLE.BUTTON}
        wrapperStyle={styles.flexShrink1}
        style={styles.sessionFeedNewButton}
        onPress={onPress}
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
          {translate('homeScreen.feed.newItemsFromFriends', {
            count,
            isWholePage,
          })}
        </Text>
        <Icon
          src={KirokuIcons.DownArrow}
          width={ARROW_SIZE}
          height={ARROW_SIZE}
          fill={theme.icon}
        />
      </PressableWithFeedback>
    </Animated.View>
  );
}

NewSessionsButton.displayName = 'NewSessionsButton';

export default NewSessionsButton;
