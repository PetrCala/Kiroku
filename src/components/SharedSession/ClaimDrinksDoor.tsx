import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import {getClaimableCount} from '@libs/SharedSessionRights';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId, SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

const CHEVRON_SIZE = 16;

type ClaimDrinksDoorProps = {
  /** The shared session the drinks are in */
  sessionId: DrinkingSessionId | undefined;

  /** The whole shared session, as the user sees it */
  sharedSession: SharedSession | undefined;

  /** The signed-in user */
  userID: UserID | undefined;

  /** Where it sits */
  style?: StyleProp<ViewStyle>;
};

/**
 * "2 to claim": the way to the drinks of a shared session nobody has claimed
 * yet (RFC §7.4). Shows only while there are any the user could take. Claims
 * don't expire, so a session that has ended has it too.
 */
function ClaimDrinksDoor({
  sessionId,
  sharedSession,
  userID,
  style,
}: ClaimDrinksDoorProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const count = getClaimableCount(sharedSession, userID);

  if (!sessionId || count === 0) {
    return null;
  }

  return (
    <PressableWithFeedback
      accessibilityLabel={translate('sharedSessionClaims.toClaimLabel', {
        count,
      })}
      accessibilityRole={CONST.ROLE.BUTTON}
      onPress={() =>
        Navigation.navigate(ROUTES.DRINKING_SESSION_CLAIM.getRoute(sessionId))
      }
      style={[styles.sessionDrinkStripDoor, style]}
      testID="session-claim-door">
      <Text style={[styles.sessionDrinkStripDoorText, styles.link]}>
        {translate('sharedSessionClaims.toClaim', {count})}
      </Text>
      <Icon
        src={KirokuIcons.ArrowRight}
        fill={theme.link}
        width={CHEVRON_SIZE}
        height={CHEVRON_SIZE}
      />
    </PressableWithFeedback>
  );
}

ClaimDrinksDoor.displayName = 'ClaimDrinksDoor';

export default ClaimDrinksDoor;
export type {ClaimDrinksDoorProps};
