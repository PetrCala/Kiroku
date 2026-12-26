import React, {useState} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import SessionMemberAvatar from '@components/SharedSession/SessionMemberAvatar';
import Text from '@components/Text';
import Tooltip from '@components/Tooltip';
import useJoinedSession from '@hooks/useJoinedSession';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getJoinedPeople} from '@libs/JoinedSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId, JoinedSessionId} from '@src/types/onyx';
import InviteKindSheet from './InviteKindSheet';

/** How many faces the control shows before the count says the rest. */
const MAX_FACES = 3;
const FACE_OVERLAP = 8;

type JoinedPeopleButtonProps = {
  /** The user's own live session */
  sessionId: DrinkingSessionId;

  /** The link it's in, if it's in one */
  joinedID: JoinedSessionId | undefined;

  /** Whether the session can be made a shared one instead */
  canShare: boolean;
};

/**
 * The live screen's control for the people the user is out with, when everybody
 * has a session of their own. It looks and works like a shared session's
 * (`SessionPeopleButton`), without a host: with nobody there it invites, and
 * then it shows the first few faces and how many people there are, and opens
 * the list of them.
 */
function JoinedPeopleButton({
  sessionId,
  joinedID,
  canShare,
}: JoinedPeopleButtonProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const joined = useJoinedSession(joinedID);
  const [isKindSheetVisible, setIsKindSheetVisible] = useState(false);
  const people = getJoinedPeople(joined);
  const hasAnybodyElse = Object.keys(joined?.members ?? {}).length > 1;

  const invite = () => {
    if (canShare) {
      setIsKindSheetVisible(true);
      return;
    }
    Navigation.navigate(
      ROUTES.DRINKING_SESSION_JOINED_INVITE.getRoute(sessionId),
    );
  };

  if (!hasAnybodyElse) {
    return (
      <>
        <Tooltip text={translate('joinedSession.people.invite')}>
          <PressableWithFeedback
            accessibilityLabel={translate('joinedSession.people.invite')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={invite}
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
        {canShare ? (
          <InviteKindSheet
            sessionId={sessionId}
            isVisible={isKindSheetVisible}
            onClose={() => setIsKindSheetVisible(false)}
          />
        ) : null}
      </>
    );
  }

  const faces = people.slice(0, MAX_FACES);
  return (
    <Tooltip text={translate('sharedSessionLive.membersScreen.title')}>
      <PressableWithFeedback
        accessibilityLabel={translate('joinedSession.people.count', {
          count: people.length,
        })}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={() =>
          Navigation.navigate(
            ROUTES.DRINKING_SESSION_JOINED_PEOPLE.getRoute(sessionId),
          )
        }
        style={[styles.sessionPeopleButton, styles.sessionPeopleButtonShared]}
        testID="session-members-button">
        <View style={[styles.flexRow, styles.alignItemsCenter]}>
          {faces.map(({userID}, index) => (
            <View
              key={userID}
              style={StyleUtils.getOverlappingItemStyle(
                index,
                MAX_FACES,
                FACE_OVERLAP,
              )}
              testID={`session-member-face-${userID}`}>
              <SessionMemberAvatar
                photoUrl={joined?.member_profiles?.[userID]?.photo_url}
                isHost={false}
                place="header"
              />
            </View>
          ))}
        </View>
        <Text style={styles.sessionPeopleCount} testID="session-members-count">
          {people.length}
        </Text>
      </PressableWithFeedback>
    </Tooltip>
  );
}

JoinedPeopleButton.displayName = 'JoinedPeopleButton';

export default JoinedPeopleButton;
