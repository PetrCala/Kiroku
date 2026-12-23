import React from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

const AVATAR_GAP = 12;
const BADGE_GAP = 8;

type SessionOwnerRowProps = {
  photoUrl: string | undefined;

  /** The friend's name */
  name: string;

  /** The session's name and its day */
  description: string;

  isLive: boolean;
};

/**
 * Whose session a page shows, its name and its day: the row a feed card starts
 * with, without its "..." (docs/session-feed.md, 8.7). A friend's session is
 * never private, so it has no private label. A long name gives way to the live
 * badge.
 */
function SessionOwnerRow({
  photoUrl,
  name,
  description,
  isLive,
}: SessionOwnerRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <View
      style={[styles.flexRow, styles.alignItemsCenter, {gap: AVATAR_GAP}]}
      testID="friend-session-owner-row">
      <ProfileImage photoUrl={photoUrl} style={styles.avatarNormal} />
      <View style={styles.flex1}>
        <View
          style={[styles.flexRow, styles.alignItemsCenter, {gap: BADGE_GAP}]}>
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
              <View
                style={{
                  width: variables.liveDotSize,
                  height: variables.liveDotSize,
                  borderRadius: variables.liveDotSize / 2,
                  backgroundColor: theme.danger,
                }}
              />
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
    </View>
  );
}

SessionOwnerRow.displayName = 'SessionOwnerRow';

export default SessionOwnerRow;
