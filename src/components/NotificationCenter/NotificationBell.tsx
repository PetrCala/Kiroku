import React from 'react';
import {StyleSheet, View} from 'react-native';
import CountBadge from '@components/CountBadge';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import useIsOnScreen from '@hooks/useIsOnScreen';
import useLocalize from '@hooks/useLocalize';
import useNotificationList from '@hooks/useNotificationList';
import useNow from '@hooks/useNow';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import {countNew} from '@libs/NotificationCenter/list';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';

const TOUCH_SIZE = 44;
const BADGE_RING = 2;

const localStyles = StyleSheet.create({
  target: {
    width: TOUCH_SIZE,
    height: TOUCH_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The ring is a disc behind the badge, not a border on it: a border would
  // take its width from the badge. The badge itself sits 6 from the top of the
  // target and ends at its right edge, so a wider number grows to the left.
  badgeRing: {
    position: 'absolute',
    top: 6 - BADGE_RING,
    right: -BADGE_RING,
    padding: BADGE_RING,
    borderRadius: 9 + BADGE_RING,
  },
});

/**
 * The bell at the end of Home's header, with how many notifications came since
 * the list was last opened (docs/notifications.md, 6.1). Opens the list.
 *
 * It reads its own data, so a new notification draws the bell again and leaves
 * the rest of Home alone. Render it only while `NOTIFICATION_BELL` is on.
 */
function NotificationBell() {
  const theme = useTheme();
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isOnScreen = useIsOnScreen();
  const now = useNow(isOnScreen);
  const {list, seenAt} = useNotificationList(now);
  const count = countNew(list, seenAt);

  return (
    <PressableWithFeedback
      accessibilityLabel={translate('notificationCenter.bellA11y', {count})}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() => Navigation.navigate(ROUTES.NOTIFICATION_CENTER)}
      style={localStyles.target}
      wrapperStyle={styles.flexShrink0}
      testID="notification-bell">
      <Icon
        src={KirokuIcons.Bell}
        width={variables.iconSizeLarge}
        height={variables.iconSizeLarge}
        fill={theme.icon}
      />
      {count > 0 && (
        <View
          style={[localStyles.badgeRing, {backgroundColor: theme.appBG}]}
          testID="notification-bell-count">
          <CountBadge count={count} />
        </View>
      )}
    </PressableWithFeedback>
  );
}

NotificationBell.displayName = 'NotificationBell';

export default NotificationBell;
