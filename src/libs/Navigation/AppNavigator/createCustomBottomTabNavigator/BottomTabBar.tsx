import type {BottomTabBarProps} from '@react-navigation/bottom-tabs';
import {View} from 'react-native';
import BottomTabBarIcon from '@components/BottomTabBarIcon';
import useBottomTabBarInset from '@hooks/useBottomTabBarInset';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import BOTTOM_TAB_CONFIG from '@navigation/AppNavigator/Navigators/bottomTabConfig';
import FriendsOpenMetrics from '@libs/FriendsOpenMetrics';
import {getReceivedRequestsCount} from '@libs/FriendUtils';
import SCREENS from '@src/SCREENS';

/**
 * Custom JS tab bar for the bottom tab navigator on every platform (web, iOS,
 * Android). It renders the four tabs from `bottomTabConfig` with a live selected
 * state. Tab switching is tap-only and instant because all tab roots stay
 * mounted (frozen while blurred). The bar height mirrors upstream Expensify's
 * `NavigationTabBar`: a flat `variables.bottomTabHeight` with no extra
 * safe-area inset. Only Android adds one, see `useBottomTabBarInset`.
 */
function BottomTabBar({state, navigation}: BottomTabBarProps) {
  const styles = useThemeStyles();
  const bottomInset = useBottomTabBarInset();
  const {translate} = useLocalize();
  const userData = useCurrentUserData();
  // Pending received friend requests, badged on the Friends tab so they're
  // visible from anywhere in the app (not only inside the Friends screen).
  const pendingRequestCount = getReceivedRequestsCount(
    userData?.friend_requests,
  );

  return (
    <View
      style={[
        styles.bottomTabBarContainer,
        styles.ph1,
        styles.bottomTabBarInset(bottomInset),
      ]}>
      {state.routes.map((route, index) => {
        const tab = BOTTOM_TAB_CONFIG.find(item => item.name === route.name);
        if (!tab) {
          return null;
        }
        const isSelected = state.index === index;
        const label = translate(tab.labelKey);
        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!isSelected && !event.defaultPrevented) {
            // The clock of the `friends_open` trace starts at the tap.
            if (route.name === SCREENS.SOCIAL.ROOT) {
              FriendsOpenMetrics.start('tab');
            }
            navigation.navigate(route.name, route.params);
          }
        };
        return (
          <BottomTabBarIcon
            key={route.key}
            src={tab.webIcon}
            label={label}
            isSelected={isSelected}
            onPress={onPress}
            accessibilityLabel={label}
            badgeCount={
              route.name === SCREENS.SOCIAL.ROOT ? pendingRequestCount : 0
            }
          />
        );
      })}
    </View>
  );
}

export default BottomTabBar;
