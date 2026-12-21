import React from 'react';
import {StyleSheet} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';

const localStyles = StyleSheet.create({
  line: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
    marginTop: 8,
    gap: 12,
  },
});

/**
 * The way to type a shared session's code by hand, as a quiet line at the end
 * of the friend list: "Have a session code? Join with a code". Typing a code
 * is the fallback way into a shared session (links, QR codes and invites do
 * most of the work), so it closes the list instead of standing above it.
 * Renders nothing while `SHARED_SESSIONS` is off.
 */
function JoinSessionEntry() {
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const theme = useTheme();
  const isEnabled = useSharedSessionsEnabled();
  if (!isEnabled) {
    return null;
  }
  return (
    <PressableWithFeedback
      accessibilityLabel={translate('friendListScreen.joinWithCode')}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() => Navigation.navigate(ROUTES.SHARED_SESSION_JOIN_CODE)}
      testID="friends-join-session"
      style={[localStyles.line, styles.borderTop]}>
      <Icon
        src={KirokuIcons.Users}
        width={variables.iconSizeMedium}
        height={variables.iconSizeMedium}
        fill={theme.icon}
      />
      <Text
        style={[styles.textLabelSupporting, styles.flex1, {color: theme.icon}]}>
        {`${translate('friendListScreen.haveSessionCode')} `}
        <Text style={[styles.textStrong, {color: theme.text}]}>
          {translate('friendListScreen.joinWithCode')}
        </Text>
      </Text>
      <Icon
        src={KirokuIcons.ArrowRight}
        width={variables.iconSizeSmall}
        height={variables.iconSizeSmall}
        fill={theme.icon}
      />
    </PressableWithFeedback>
  );
}

JoinSessionEntry.displayName = 'JoinSessionEntry';

export default JoinSessionEntry;
