import React from 'react';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Tooltip from '@components/Tooltip';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId} from '@src/types/onyx';

type SessionPeopleButtonProps = {
  /** The live session people are invited to */
  sessionId: DrinkingSessionId;
};

/**
 * The live session header's one control for the people in it: it opens the
 * invite screen, with the QR code and the code to read out (RFC §7.2).
 *
 * It sits in the header beside "End session", small and on the tabs' fill,
 * so it takes nothing from the drink wheel, the Add button or the last
 * drinks below.
 */
function SessionPeopleButton({sessionId}: SessionPeopleButtonProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <Tooltip text={translate('sharedSessionLive.invite')}>
      <PressableWithFeedback
        accessibilityLabel={translate('sharedSessionLive.inviteLabel')}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() =>
          Navigation.navigate(
            ROUTES.DRINKING_SESSION_INVITE.getRoute(sessionId),
          )
        }
        style={styles.sessionPeopleButton}
        testID="session-invite-button">
        <Icon
          src={KirokuIcons.AddUser}
          fill={theme.icon}
          width={variables.iconSizeNormal}
          height={variables.iconSizeNormal}
        />
      </PressableWithFeedback>
    </Tooltip>
  );
}

SessionPeopleButton.displayName = 'SessionPeopleButton';

export default SessionPeopleButton;
export type {SessionPeopleButtonProps};
