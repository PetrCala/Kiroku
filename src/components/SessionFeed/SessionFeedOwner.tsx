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

const LOCK_SIZE = 12;
const COIN_SIZE = 15;

type SessionFeedOwnerProps = {
  /** For the Plus coin beside the name. Without it there is none */
  ownerID?: UserID;

  /** The owner's name, or "You" */
  name: string;

  isLive: boolean;
  isPrivate: boolean;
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
}: SessionFeedOwnerProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <View style={[styles.flexRow, styles.alignItemsCenter, styles.gap2]}>
      <View style={styles.sessionFeedName}>
        <Text
          style={[styles.textNormal, styles.textStrong, styles.flexShrink1]}
          numberOfLines={1}
          testID="session-feed-owner">
          {name}
        </Text>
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
