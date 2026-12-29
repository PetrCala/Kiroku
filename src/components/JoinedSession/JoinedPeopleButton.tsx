import React from 'react';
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
import useWindowDimensions from '@hooks/useWindowDimensions';
import {getJoinedPeople} from '@libs/JoinedSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId, JoinedSessionId} from '@src/types/onyx';

const FACE_OVERLAP = 8;

/**
 * How many faces the control shows before the count says the rest. On a narrow
 * phone every face takes from the session's name and time next to it.
 */
function getMaxFaces(windowWidth: number): number {
  if (windowWidth < 360) {
    return 1;
  }
  return windowWidth < 400 ? 2 : 3;
}

type JoinedPeopleButtonProps = {
  /** The user's own live session */
  sessionId: DrinkingSessionId;

  /** The link it's in, if it's in one */
  joinedID: JoinedSessionId | undefined;

  /** Whether anybody else is in the link, see `useIsTogether` */
  isTogether: boolean;

  /** Show who they are */
  onEveryonePress: () => void;
};

/**
 * The live screen's control for the people the user is out with, when everybody
 * has a session of their own. It looks like a shared session's
 * (`SessionPeopleButton`), without a host: with nobody there it invites, and
 * then it shows the first few faces and how many people there are, and goes to
 * the "Everyone" tab.
 */
function JoinedPeopleButton({
  sessionId,
  joinedID,
  isTogether,
  onEveryonePress,
}: JoinedPeopleButtonProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const joined = useJoinedSession(joinedID);
  const {windowWidth} = useWindowDimensions();
  const people = getJoinedPeople(joined);
  if (!isTogether) {
    return (
      <Tooltip text={translate('joinedSession.people.invite')}>
        <PressableWithFeedback
          accessibilityLabel={translate('joinedSession.people.invite')}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={() =>
            Navigation.navigate(
              ROUTES.DRINKING_SESSION_JOINED_INVITE.getRoute(sessionId),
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

  const maxFaces = getMaxFaces(windowWidth);
  const faces = people.slice(0, maxFaces);
  return (
    <Tooltip text={translate('liveSessionScreen.tabEveryone')}>
      <PressableWithFeedback
        accessibilityLabel={translate('joinedSession.people.count', {
          count: people.length,
        })}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={onEveryonePress}
        style={[styles.sessionPeopleButton, styles.sessionPeopleButtonShared]}
        testID="session-members-button">
        <View style={[styles.flexRow, styles.alignItemsCenter]}>
          {faces.map(({userID}, index) => (
            <View
              key={userID}
              style={StyleUtils.getOverlappingItemStyle(
                index,
                maxFaces,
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
