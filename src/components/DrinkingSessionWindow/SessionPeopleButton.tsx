import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import SessionMemberAvatar from '@components/SharedSession/SessionMemberAvatar';
import Text from '@components/Text';
import Tooltip from '@components/Tooltip';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import {
  getActiveMembers,
  getSessionHostName,
  isSessionAdmin,
} from '@libs/SharedSessionUtils';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId, SharedSession} from '@src/types/onyx';

/** How many faces the control shows before the count says the rest. */
const MAX_FACES = 3;
const FACE_OVERLAP = 8;

type SessionPeopleButtonProps = {
  /** The live session the people are in, or are invited to */
  sessionId: DrinkingSessionId;

  /**
   * The whole shared session, once the session is shared and this device
   * holds it. Without it the control invites.
   */
  sharedSession?: SharedSession;
};

/**
 * The live session header's one control for the people in it (RFC §7.2). While
 * the user is alone in the session it invites: it opens the invite screen with
 * the QR code and the code to read out. Once someone else is in it or invited,
 * it shows who is in it (the first few faces, the host's with a crown, and how
 * many there are) and opens the members, where inviting more people is one tap
 * away.
 *
 * It sits in the header beside "End session", small and on the tabs' fill,
 * so it takes nothing from the drink wheel, the Add button or the last
 * drinks below.
 */
function SessionPeopleButton({
  sessionId,
  sharedSession,
}: SessionPeopleButtonProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const members = getActiveMembers(sharedSession);
  const hasInvited = Object.values(sharedSession?.members ?? {}).some(
    member => member?.status === CONST.SESSION.MEMBER_STATUS.INVITED,
  );

  // Alone in it (shared or not), a face and "1" would say nothing: the
  // control invites until someone else joins or is invited.
  if (members.length < 2 && !hasInvited) {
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

  const faces = members.slice(0, MAX_FACES);
  return (
    <Tooltip text={translate('sharedSessionLive.members')}>
      <PressableWithFeedback
        accessibilityLabel={translate('sharedSessionLive.membersLabel', {
          count: members.length,
          hostName: getSessionHostName(sharedSession),
        })}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() =>
          Navigation.navigate(
            ROUTES.DRINKING_SESSION_MEMBERS.getRoute(sessionId),
          )
        }
        style={[styles.sessionPeopleButton, styles.sessionPeopleButtonShared]}
        testID="session-members-button">
        <View style={[styles.flexRow, styles.alignItemsCenter]}>
          {faces.map(({userID}, index) => (
            <View
              key={userID}
              // The host comes first and stays whole, crown and all: each face
              // lies on top of the one after it.
              style={StyleUtils.getOverlappingItemStyle(
                index,
                MAX_FACES,
                FACE_OVERLAP,
              )}
              testID={`session-member-face-${userID}`}>
              <SessionMemberAvatar
                photoUrl={sharedSession?.member_profiles?.[userID]?.photo_url}
                isHost={isSessionAdmin(sharedSession, userID)}
                place="header"
              />
            </View>
          ))}
        </View>
        <Text style={styles.sessionPeopleCount} testID="session-members-count">
          {members.length}
        </Text>
      </PressableWithFeedback>
    </Tooltip>
  );
}

SessionPeopleButton.displayName = 'SessionPeopleButton';

export default SessionPeopleButton;
export type {SessionPeopleButtonProps};
