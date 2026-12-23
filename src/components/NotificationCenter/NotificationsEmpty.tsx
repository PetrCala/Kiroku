import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Text from '@components/Text';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';

const BELL_SIZE = 36;

type NotificationsEmptyProps = {
  title: string;
  message?: string;

  /** What the user can do about it. While it's being done, `isLoading`. */
  action?: {text: string; onPress: () => void; isLoading: boolean};
};

/** What the notification list shows instead of rows. */
function NotificationsEmpty({title, message, action}: NotificationsEmptyProps) {
  const theme = useTheme();
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  return (
    <View style={styles.notificationsEmpty} testID="notifications-empty">
      <Icon
        src={KirokuIcons.Bell}
        width={BELL_SIZE}
        height={BELL_SIZE}
        fill={theme.icon}
      />
      <Text
        style={[
          styles.headerText,
          styles.textLarge,
          styles.textAlignCenter,
          styles.mt4,
          styles.notificationsEmptyTitle,
        ]}>
        {title}
      </Text>
      {!!message && (
        <Text
          style={[
            styles.textAlignCenter,
            StyleUtils.getColorStyle(theme.icon),
            styles.mt1Half,
          ]}>
          {message}
        </Text>
      )}
      {!!action && (
        <View style={styles.mt4}>
          <Button
            text={action.text}
            isLoading={action.isLoading}
            onPress={action.onPress}
          />
        </View>
      )}
    </View>
  );
}

NotificationsEmpty.displayName = 'NotificationsEmpty';

export default NotificationsEmpty;
