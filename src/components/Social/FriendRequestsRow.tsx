import React, {useEffect, useRef} from 'react';
import {StyleSheet, View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import CountBadge from '@components/CountBadge';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ProfileImage from '@components/ProfileImage';
import Text from '@components/Text';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {objKeys} from '@libs/DataHandling';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import * as Profile from '@userActions/Profile';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';

/** How many requesters the row shows as overlapping photos. */
const MAX_STACKED_AVATARS = 3;
/** How far each stacked photo tucks under the one before it. */
const STACKED_AVATAR_OVERLAP = 8;
const STACKED_AVATAR_BORDER = 2;

const localStyles = StyleSheet.create({
  card: {
    minHeight: 56,
    marginHorizontal: 12,
    marginVertical: 4,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 10,
  },
  stackedAvatar: {
    borderRadius: (variables.avatarSizeSmall + 2 * STACKED_AVATAR_BORDER) / 2,
    borderWidth: STACKED_AVATAR_BORDER,
    overflow: 'hidden',
  },
});

/**
 * Friend requests waiting for an answer, as one row at the top of the friend
 * list: the requesters' photos, a count, and a chevron into the requests
 * screen (which lists sent requests too). Renders nothing when no request is
 * waiting, so the list only gives it room when there is something to answer.
 */
function FriendRequestsRow() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const userData = useCurrentUserData();
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);

  const friendRequests = userData?.friend_requests;
  const receivedIDs = objKeys(friendRequests).filter(
    userID => friendRequests?.[userID] === CONST.FRIEND_REQUEST_STATUS.RECEIVED,
  );
  const stackedIDs = receivedIDs.slice(0, MAX_STACKED_AVATARS);

  // Requesters are not friends yet, so their profiles are often not here. Ask
  // for the ones the row shows, once each; until they land the photo is the
  // default one.
  const requestedIDs = useRef(new Set<string>());
  const missingKey = stackedIDs
    .filter(userID => !userDataList?.[userID]?.profile)
    .join(',');
  useEffect(() => {
    if (!missingKey || isOffline) {
      return;
    }
    const toRequest = missingKey
      .split(',')
      .filter(userID => !requestedIDs.current.has(userID));
    if (toRequest.length === 0) {
      return;
    }
    toRequest.forEach(userID => requestedIDs.current.add(userID));
    Profile.fetchUserProfiles(toRequest).catch(() => undefined);
  }, [missingKey, isOffline]);

  if (receivedIDs.length === 0) {
    return null;
  }

  return (
    <PressableWithFeedback
      accessibilityLabel={translate('friendListScreen.friendRequestsA11y', {
        count: receivedIDs.length,
      })}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() => Navigation.navigate(ROUTES.SOCIAL_FRIEND_REQUESTS)}
      testID="friends-requests-row"
      style={[localStyles.card, {backgroundColor: theme.cardSoftBG}]}>
      <View style={styles.flexRow}>
        {stackedIDs.map((userID, index) => (
          <View
            key={userID}
            style={[
              localStyles.stackedAvatar,
              {
                marginLeft: index === 0 ? 0 : -STACKED_AVATAR_OVERLAP,
                zIndex: stackedIDs.length - index,
                borderColor: theme.cardSoftBG,
                backgroundColor: theme.buttonDefaultBG,
              },
            ]}>
            <ProfileImage
              photoUrl={userDataList?.[userID]?.profile?.photo_url}
              style={styles.avatarSmall}
            />
          </View>
        ))}
      </View>
      <Text style={[styles.headerText, styles.flexShrink1]} numberOfLines={1}>
        {translate('socialScreen.friendRequests')}
      </Text>
      <CountBadge count={receivedIDs.length} />
      <View style={styles.flex1} />
      <Icon
        src={KirokuIcons.ArrowRight}
        width={variables.iconSizeSmall}
        height={variables.iconSizeSmall}
        fill={theme.icon}
      />
    </PressableWithFeedback>
  );
}

FriendRequestsRow.displayName = 'FriendRequestsRow';

export default FriendRequestsRow;
