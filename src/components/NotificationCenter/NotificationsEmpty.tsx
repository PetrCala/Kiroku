import React from 'react';
import {StyleSheet, View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Text from '@components/Text';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';

const BELL_SIZE = 36;

const localStyles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 44,
    // Lifts it above the middle of the screen.
    paddingBottom: 132,
  },
  title: {
    marginTop: 16,
    lineHeight: 22,
  },
  message: {
    marginTop: 6,
  },
  action: {
    marginTop: 16,
  },
});

type NotificationsEmptyProps = {
  title: string;
  message?: string;

  /** What the user can do about it */
  action?: {text: string; onPress: () => void};
};

/** What the notification list shows instead of rows. */
function NotificationsEmpty({title, message, action}: NotificationsEmptyProps) {
  const theme = useTheme();
  const styles = useThemeStyles();
  return (
    <View style={localStyles.container} testID="notifications-empty">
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
          localStyles.title,
        ]}>
        {title}
      </Text>
      {!!message && (
        <Text
          style={[
            styles.textAlignCenter,
            {color: theme.icon},
            localStyles.message,
          ]}>
          {message}
        </Text>
      )}
      {!!action && (
        <View style={localStyles.action}>
          <Button text={action.text} onPress={action.onPress} />
        </View>
      )}
    </View>
  );
}

NotificationsEmpty.displayName = 'NotificationsEmpty';

export default NotificationsEmpty;
