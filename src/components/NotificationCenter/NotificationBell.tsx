import React from 'react';
import {View} from 'react-native';
import CountBadge from '@components/CountBadge';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import useIsOnScreen from '@hooks/useIsOnScreen';
import useLocalize from '@hooks/useLocalize';
import useNotificationList from '@hooks/useNotificationList';
import useNow from '@hooks/useNow';
import useSeenCatchUp from '@hooks/useSeenCatchUp';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import {countNew} from '@libs/NotificationCenter/list';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';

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
  const {data, isLoaded, list, seenAt} = useNotificationList(now);
  useSeenCatchUp({data, isLoaded, seenAt});
  const count = countNew(list, seenAt);

  return (
    <PressableWithFeedback
      accessibilityLabel={translate('notificationCenter.bellA11y', {count})}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() => Navigation.navigate(ROUTES.NOTIFICATION_CENTER)}
      style={styles.notificationBell}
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
          style={styles.notificationBellCount}
          testID="notification-bell-count">
          <CountBadge count={count} />
        </View>
      )}
    </PressableWithFeedback>
  );
}

NotificationBell.displayName = 'NotificationBell';

export default NotificationBell;
