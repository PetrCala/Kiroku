import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import {useUserData} from '@components/OnyxProvider';
import Text from '@components/Text';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useDayStartHour from '@hooks/useDayStartHour';
import useIsStillInFront from '@hooks/useIsStillInFront';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useThemeStyles from '@hooks/useThemeStyles';
import {isBlocked} from '@libs/BlockUtils';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {getGroupSessions} from '@libs/GroupUtils';
import type {GroupSessionEntry} from '@libs/GroupUtils';
import * as GroupSession from '@userActions/GroupSession';
import type {GroupSessionErrorKind} from '@userActions/GroupSession';
import type {DrinkingSessionId, Group, GroupID} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import describeGroupSession from './describeGroupSession';

type GroupSessionCardProps = {
  session: GroupSessionEntry;
  group: Group;
  userID: UserID | undefined;
  isOffline: boolean;

  /** Whether this session is being opened right now */
  isOpening: boolean;

  /** Join it, or open it for somebody who's in it */
  onOpen: (session: GroupSessionEntry) => void;
};

/**
 * One session that's on: the badge Home's live card has, whose it is, its name,
 * since when it's on and who's in it, and the button that leads there.
 */
function GroupSessionCard({
  session,
  group,
  userID,
  isOffline,
  isOpening,
  onOpen,
}: GroupSessionCardProps) {
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const {friends, timezone} = useCurrentUserData();
  const userDataList = useUserData();
  const ownHour = useOwnDayStartHour();
  // Midnight for a host who isn't a friend: only friends' preferences are here.
  const hostHour = useDayStartHour(
    userDataList?.[session.host_id]?.preferences,
  );
  const {sessionId, is_member: isMember} = session;
  const {sessionName, host, detail} = describeGroupSession({
    session,
    group,
    userID,
    friends,
    timezone: timezone?.selected,
    dayStartHour: session.host_id === userID ? ownHour : hostHour,
    locale: preferredLocale,
    translate,
  });

  return (
    <View style={styles.groupCard} testID={`group-session-${sessionId}`}>
      <View style={[styles.flexRow, styles.alignItemsCenter, styles.mb1]}>
        <View style={[styles.liveDot, styles.mr2]} />
        <Text
          style={[
            styles.textLabelSupporting,
            styles.textStrong,
            styles.textDanger,
            // Whoever hosts it, their name is what gets cut.
            styles.flexShrink0,
          ]}
          numberOfLines={1}>
          {translate('homeScreen.liveSessionCard.label')}
        </Text>
        {!!host && (
          <Text
            style={[styles.textLabelSupporting, styles.ml2, styles.flexShrink1]}
            numberOfLines={1}
            testID={`group-session-host-${sessionId}`}>
            {host}
          </Text>
        )}
      </View>
      <View style={[styles.flexRow, styles.alignItemsCenter, styles.gap3]}>
        <View style={styles.flex1}>
          <Text style={styles.headerText} numberOfLines={1}>
            {sessionName}
          </Text>
          {/* It ends with how many more there are, so none of it is cut. */}
          <Text
            style={styles.mutedTextLabel}
            testID={`group-session-detail-${sessionId}`}>
            {detail}
          </Text>
        </View>
        <Button
          success
          medium
          text={translate(
            isMember ? 'groups.session.open' : 'groups.session.join',
          )}
          accessibilityLabel={translate(
            isMember ? 'groups.session.openA11y' : 'groups.session.joinA11y',
            {sessionName},
          )}
          onPress={() => onOpen(session)}
          isLoading={isOpening}
          // Joining needs the server. Opening one's own doesn't.
          isDisabled={!isMember && isOffline}
          innerStyles={styles.groupCardButton}
          testID={`group-session-open-${sessionId}`}
        />
      </View>
    </View>
  );
}

type GroupSessionsProps = {
  groupID: GroupID;
  group: Group;
  userID: UserID | undefined;
  isOffline: boolean;

  /** Read the group again: a session that wouldn't open may be over */
  onFailed: () => void;
};

/**
 * The sessions that are on in a group, at the top of its page (docs/groups.md,
 * 4.3 and 4.8). Usually none or one: each host can have one here. Joining goes
 * through the screen every join goes through.
 *
 * Why one didn't open is said under them all, because its own card is gone with
 * the next read if the session is over.
 */
function GroupSessions({
  groupID,
  group,
  userID,
  isOffline,
  onFailed,
}: GroupSessionsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {blocked} = useCurrentUserData();
  const isStillInFront = useIsStillInFront();
  const [openingID, setOpeningID] = useState<DrinkingSessionId>();
  const [errorKind, setErrorKind] = useState<GroupSessionErrorKind>();

  const sessions = getGroupSessions(group).filter(
    session => !isBlocked(blocked, session.host_id),
  );
  if (sessions.length === 0 && !errorKind) {
    return null;
  }

  const open = ({sessionId, is_member: isMember}: GroupSessionEntry) => {
    if (openingID) {
      return;
    }
    setErrorKind(undefined);
    setOpeningID(sessionId);
    const opening = isMember
      ? GroupSession.openGroupSession(sessionId, isStillInFront)
      : GroupSession.joinGroupSession(groupID, sessionId, isStillInFront);
    opening
      .catch((error: unknown) => {
        setErrorKind(GroupSession.getGroupSessionErrorKind(error));
        onFailed();
      })
      .finally(() => setOpeningID(undefined));
  };

  return (
    <View style={[styles.gap2, styles.pb3]} testID="group-sessions">
      {sessions.map(session => (
        <GroupSessionCard
          key={session.sessionId}
          session={session}
          group={group}
          userID={userID}
          isOffline={isOffline}
          isOpening={openingID === session.sessionId}
          onOpen={open}
        />
      ))}
      {!!errorKind && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.textLabel, styles.textDanger, styles.ph4]}
          testID="group-sessions-error">
          {translate(
            getGroupErrorTextPath(errorKind, 'groups.session.couldNotJoin'),
          )}
        </Text>
      )}
    </View>
  );
}

GroupSessions.displayName = 'GroupSessions';

export default GroupSessions;
