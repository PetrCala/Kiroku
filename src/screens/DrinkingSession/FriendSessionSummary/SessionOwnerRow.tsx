import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

/** Out to the page's edges, and as high as a target has to be. */
const HIT_SLOP = {top: 8, bottom: 8, left: 16, right: 16};

type SessionOwnerRowProps = {
  photoUrl: string | undefined;

  /** The friend's name */
  name: string;

  /** The session's name and its day */
  description: string;

  isLive: boolean;

  /**
   * What a screen reader says for the top of the page, before what a tap does.
   * The number and the scale next to it have no words of their own.
   */
  summary: string;

  /** Open the friend's profile */
  onPress: () => void;
};

/**
 * Whose session a page shows, its name and its day: the row a feed card starts
 * with, without its "..." (docs/session-feed.md, 8.7). A friend's session is
 * never private, so it has no private label. A long name gives way to the live
 * badge.
 *
 * All of it opens their profile, not only the face and the name as on the card:
 * here there's no session left to open, so a tap just beside them means the same.
 */
function SessionOwnerRow({
  photoUrl,
  name,
  description,
  isLive,
  summary,
  onPress,
}: SessionOwnerRowProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <PressableWithFeedback
      accessibilityLabel={`${summary}, ${translate(
        'homeScreen.feed.menu.openProfile',
        {displayName: name},
      )}`}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={onPress}
      hitSlop={HIT_SLOP}
      style={[styles.flexRow, styles.alignItemsCenter, styles.gap3]}
      testID="friend-session-owner-row">
      <ProfileImage photoUrl={photoUrl} style={styles.avatarNormal} />
      <View style={styles.flex1}>
        <View style={[styles.flexRow, styles.alignItemsCenter, styles.gap2]}>
          <Text
            style={[styles.textNormal, styles.textStrong, styles.flexShrink1]}
            numberOfLines={1}
            testID="friend-session-owner">
            {name}
          </Text>
          {isLive ? (
            <View
              style={[styles.flexRow, styles.alignItemsCenter, styles.gap1]}
              testID="friend-session-live">
              <View style={styles.liveDot} />
              <Text style={[styles.textLabel, styles.textStrong]}>
                {translate('homeScreen.feed.live')}
              </Text>
            </View>
          ) : null}
        </View>
        <Text
          style={styles.mutedTextLabel}
          numberOfLines={1}
          testID="friend-session-description">
          {description}
        </Text>
      </View>
    </PressableWithFeedback>
  );
}

SessionOwnerRow.displayName = 'SessionOwnerRow';

export default SessionOwnerRow;
