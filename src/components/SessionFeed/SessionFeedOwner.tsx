import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PlusCoinForUser} from '@components/Plus/PlusCoin';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import ProfileTouchable from './ProfileTouchable';

const LOCK_SIZE = 12;
const COIN_SIZE = 15;

/** Up to the card's edge, and not down: the session's name is right below. */
const NAME_HIT_SLOP = {top: 12, left: 6, right: 6};

type SessionFeedOwnerProps = {
  /** For the Plus coin beside the name. Without it there is none */
  ownerID?: UserID;

  /** The owner's name, or "You" */
  name: string;

  isLive: boolean;
  isPrivate: boolean;

  /** What a tap on the name does, if it isn't part of what it lies on */
  onPressName?: () => void;
};

/**
 * Whose session it is, with "Live" or "Only you" beside the name. Only the name
 * gives way when it's long.
 */
function SessionFeedOwner({
  ownerID,
  name,
  isLive,
  isPrivate,
  onPressName,
}: SessionFeedOwnerProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <View style={[styles.flexRow, styles.alignItemsCenter, styles.gap2]}>
      <View style={styles.sessionFeedName}>
        <ProfileTouchable
          onPress={onPressName}
          hitSlop={NAME_HIT_SLOP}
          wrapperStyle={styles.flexShrink1}
          testID="session-feed-name-button">
          <Text
            style={[styles.textNormal, styles.textStrong, styles.flexShrink1]}
            numberOfLines={1}
            testID="session-feed-owner">
            {name}
          </Text>
        </ProfileTouchable>
        {!!ownerID && <PlusCoinForUser userID={ownerID} size={COIN_SIZE} />}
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
        <View style={styles.sessionFeedPrivate} testID="session-feed-private">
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
  );
}

SessionFeedOwner.displayName = 'SessionFeedOwner';

export default SessionFeedOwner;
