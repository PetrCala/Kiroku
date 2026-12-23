import {useFocusEffect} from '@react-navigation/native';
import React, {useEffect} from 'react';
import {View} from 'react-native';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {StackScreenProps} from '@react-navigation/stack';
import type {BottomTabNavigatorParamList} from '@libs/Navigation/types';
import ScreenWrapper from '@components/ScreenWrapper';
import OfflineIndicator from '@components/OfflineIndicator';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useBottomTabBarHeight from '@hooks/useBottomTabBarHeight';
import useFriendsOpenOnArrival from '@hooks/useFriendsOpenOnArrival';
import useGroupListRefresh from '@hooks/useGroupListRefresh';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import FriendListScreen from './FriendListScreen';

/** Extends the 36px pill's touch target to 44pt vertically. */
const ADD_FRIENDS_HIT_SLOP = {top: 4, bottom: 4, left: 4, right: 4};

/**
 * The one entry point for adding friends: a labeled brand pill in the header,
 * so it reads as a button. It opens the Add friends hub on
 * the "Your code" tab; search is the hub's second tab.
 */
function AddFriendsButton() {
  const theme = useTheme();
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  return (
    <PressableWithFeedback
      accessibilityLabel={translate('socialScreen.addFriends')}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() => Navigation.navigate(ROUTES.SOCIAL_ADD_FRIENDS.getRoute())}
      hitSlop={ADD_FRIENDS_HIT_SLOP}
      style={styles.addFriendsButton}>
      <Icon
        src={KirokuIcons.AddUser}
        width={variables.iconSizeSmall}
        height={variables.iconSizeSmall}
        fill={theme.textOnBrand}
      />
      <Text style={[styles.textNormal, styles.textStrong, styles.textOnBrand]}>
        {translate('socialScreen.addFriends')}
      </Text>
    </PressableWithFeedback>
  );
}

type SocialScreenProps = StackScreenProps<
  BottomTabNavigatorParamList,
  typeof SCREENS.SOCIAL.ROOT
>;

/**
 * The Friends tab: a header with the way to add friends, and under it one
 * scrolling list (see `FriendListScreen`). Friend requests are a row in that
 * list and a screen of their own, no longer a second tab here.
 */
function SocialScreen({route, navigation}: SocialScreenProps) {
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const bottomTabBarHeight = useBottomTabBarHeight();

  // Their groups and the invites waiting for them, whenever they look here.
  const refreshGroupList = useGroupListRefresh();
  useFocusEffect(refreshGroupList);

  // A `tab` param arrives with a tapped friend-request notification and with
  // links made when requests were a tab here (`social?tab=friendRequests`).
  // Open the requests screen over the list then. The param is cleared either
  // way, so a later notification can open the screen again.
  const requestedTab = route.params?.tab;
  useFriendsOpenOnArrival(navigation, requestedTab);
  useEffect(() => {
    if (!requestedTab) {
      return;
    }
    navigation.setParams({tab: undefined});
    if (requestedTab === 'friendRequests') {
      Navigation.navigate(ROUTES.SOCIAL_FRIEND_REQUESTS);
    }
  }, [navigation, requestedTab]);

  return (
    <ScreenWrapper
      testID={SocialScreen.displayName}
      includeSafeAreaPaddingBottom={false}
      shouldShowOfflineIndicator={false}>
      <HeaderWithBackButton
        title={translate('socialScreen.title')}
        shouldShowBackButton={false}
        // The title moves to the start so the labeled pill has room on the
        // right.
        shouldAlignTitleStart
        customRightButton={<AddFriendsButton />}
      />
      {/* The native bottom tab bar overlays the screen: keep the list above it. */}
      <View
        style={[styles.flex1, StyleUtils.getPaddingBottom(bottomTabBarHeight)]}>
        <FriendListScreen />
      </View>
      <OfflineIndicator
        style={StyleUtils.getMarginBottom(bottomTabBarHeight)}
      />
    </ScreenWrapper>
  );
}

SocialScreen.displayName = 'SocialScreen';
export default SocialScreen;
