import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PlusCoinForUser} from '@components/Plus/PlusCoin';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {UserID} from '@src/types/onyx/OnyxCommon';

const LOCK_SIZE = 12;
const COIN_SIZE = 15;

type SessionFeedWhoProps = {
  ownerID: UserID;

  photoUrl: string | undefined;

  /** The owner's name, or "You" */
  name: string;

  /** The session's name and its day */
  description: string;

  isLive: boolean;
  isPrivate: boolean;
};

/**
 * The top row of a feed card: whose session, its name and its day, and whether
 * it's running or kept private. A long name gives way to that last part.
 */
function SessionFeedWho({
  ownerID,
  photoUrl,
  name,
  description,
  isLive,
  isPrivate,
}: SessionFeedWhoProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <View style={styles.sessionFeedWho}>
      <ProfileImage photoUrl={photoUrl} style={styles.avatarNormal} />
      <View style={styles.flex1}>
        <View
          // The name with "Live" or "Only you" beside it. Only the name gives way.
          style={[styles.flexRow, styles.alignItemsCenter, styles.gap2]}>
          <View style={styles.sessionFeedName}>
            <Text
              style={[styles.textNormal, styles.textStrong, styles.flexShrink1]}
              numberOfLines={1}
              testID="session-feed-owner">
              {name}
            </Text>
            <PlusCoinForUser userID={ownerID} size={COIN_SIZE} />
          </View>
          {!!isLive && (
            <View
              style={[styles.flexRow, styles.alignItemsCenter, styles.gap1]}
              testID="session-feed-live">
              <View style={styles.liveDot} />
              <Text style={[styles.textLabel, styles.textStrong]}>
                {translate('homeScreen.feed.live')}
              </Text>
            </View>
          )}
          {!!isPrivate && (
            <View
              style={styles.sessionFeedPrivate}
              testID="session-feed-private">
              <Icon
                src={KirokuIcons.Lock}
                width={LOCK_SIZE}
                height={LOCK_SIZE}
                fill={theme.icon}
              />
              <Text style={styles.mutedTextLabel}>
                {translate('homeScreen.feed.onlyYou')}
              </Text>
            </View>
          )}
        </View>
        <Text style={styles.mutedTextLabel} numberOfLines={1}>
          {description}
        </Text>
      </View>
    </View>
  );
}

SessionFeedWho.displayName = 'SessionFeedWho';

export default SessionFeedWho;
