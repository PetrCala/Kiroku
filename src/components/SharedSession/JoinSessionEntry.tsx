import React from 'react';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useSessionCodesEnabled from '@hooks/useSessionCodesEnabled';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';

/**
 * The way to type a shared session's code by hand, as a quiet line at the end
 * of the friend list: "Have a session code? Join with a code". Typing a code
 * is the fallback way into a shared session (links, QR codes and invites do
 * most of the work), so it closes the list instead of standing above it.
 * Renders nothing while neither shared nor joined sessions are on.
 */
function JoinSessionEntry() {
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const theme = useTheme();
  const isEnabled = useSessionCodesEnabled();
  if (!isEnabled) {
    return null;
  }
  return (
    <PressableWithFeedback
      accessibilityLabel={translate('friendListScreen.joinWithCode')}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() => Navigation.navigate(ROUTES.SHARED_SESSION_JOIN_CODE)}
      testID="friends-join-session"
      style={[styles.friendListEndLine, styles.borderTop, styles.mt2]}>
      <Icon
        src={KirokuIcons.Users}
        width={variables.iconSizeMedium}
        height={variables.iconSizeMedium}
        fill={theme.icon}
      />
      <Text
        style={[
          styles.textLabelSupporting,
          styles.flex1,
          styles.textIconColor,
        ]}>
        {`${translate('friendListScreen.haveSessionCode')} `}
        <Text style={[styles.textStrong, styles.textPlainColor]}>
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
