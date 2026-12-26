import React, {useEffect, useRef, useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import usePendingJoinedInvites from '@hooks/usePendingJoinedInvites';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useSteadyPress from '@hooks/useSteadyPress';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import {
  getJoinedInviteName,
  getMissingInviterIDs,
  getPendingSessionInvites,
  getSessionInviteName,
  getSessionInviter,
} from '@libs/SessionInviteUtils';
import type {
  PendingSessionInvite,
  SessionInviter,
} from '@libs/SessionInviteUtils';
import variables from '@styles/variables';
import * as Profile from '@userActions/Profile';
import declineSessionInvite, {
  declineJoinedInvite,
} from '@userActions/SessionInvite';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {Route} from '@src/ROUTES';
import type {JoinedInvite, UserDataList} from '@src/types/onyx';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import Button from './Button';
import Icon from './Icon';
import * as KirokuIcons from './Icon/KirokuIcons';
import {PressableWithFeedback} from './Pressable';
import ProfileImage from './ProfileImage';
import StackedAvatars from './StackedAvatars';
import Text from './Text';

const CHEVRON_SIZE = 16;
const DECLINE_ICON_SIZE = 12;
/** How many inviters the collapsed card shows as overlapping avatars. */
const MAX_STACKED_AVATARS = 3;
/** How far each stacked avatar tucks under the one before it. */
const STACKED_AVATAR_OVERLAP = 14;

/** An invite to a session: to a shared one, or to join it with the user's. */
type InviteItem = {
  /** The session it's for, or the link */
  id: string;

  /** What the row's test IDs begin with */
  testIDPrefix: 'session-invite' | 'joined-invite';

  invited_by: string;

  /** Unknown for a few old invites to shared sessions */
  invitedAt: number | undefined;

  sessionName: string;

  /** Where it's answered */
  route: Route;

  /** Takes the invite away at once. Rejects when it's back. */
  decline: () => Promise<void>;
};

function getSharedItem(
  invite: PendingSessionInvite,
  timezone: SelectedTimezone | undefined,
): InviteItem {
  const {sessionId, invited_by: invitedBy, invited_at: invitedAt} = invite;
  return {
    id: sessionId,
    testIDPrefix: 'session-invite',
    invited_by: invitedBy,
    invitedAt,
    sessionName: getSessionInviteName(invite, timezone),
    route: ROUTES.SHARED_SESSION_INVITE_ACCEPT.getRoute(sessionId),
    decline: () => declineSessionInvite(invite),
  };
}

function getJoinedItem(invite: JoinedInvite): InviteItem {
  return {
    id: invite.joined_id,
    testIDPrefix: 'joined-invite',
    invited_by: invite.invited_by,
    invitedAt: invite.invited_at,
    sessionName: getJoinedInviteName(invite),
    route: ROUTES.JOINED_SESSION_INVITE_ACCEPT.getRoute(invite.joined_id),
    decline: () => declineJoinedInvite(invite),
  };
}

type InviteRowProps = {
  invite: InviteItem;
  userDataList: UserDataList | undefined;
  isOffline: boolean;
  onDecline: (invite: InviteItem) => void;

  /** Gives the answer, unless the rows have only just moved */
  onAnswer: (giveAnswer: () => void) => void;
};

/**
 * One invite: who sent it, the session it is for, a round button to decline
 * it and Join, which opens the accept screen (the friendship confirmation and
 * the move-or-keep choice live there). The row is as tall as the last-session
 * banner, so a single invite costs Home one compact row.
 */
function InviteRow({
  invite,
  userDataList,
  isOffline,
  onDecline,
  onAnswer,
}: InviteRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const inviter = getSessionInviter(invite, userDataList);
  const inviterName =
    inviter.displayName ?? translate('sharedSessionInvites.homeCard.someone');
  const {id, testIDPrefix, sessionName} = invite;

  return (
    <View
      style={[styles.p3, styles.flexRow, styles.alignItemsCenter]}
      testID={`${testIDPrefix}-${id}`}>
      <ProfileImage photoUrl={inviter.photoUrl} style={styles.avatarNormal} />
      <View
        accessible
        accessibilityLabel={translate(
          'sharedSessionInvites.homeCard.inviteA11y',
          {displayName: inviterName, sessionName},
        )}
        style={[styles.flex1, styles.ml3, styles.mr2]}>
        <Text
          style={[styles.textLabelSupporting, styles.textStrong, styles.mb1]}
          numberOfLines={1}>
          {inviter.displayName
            ? translate('sharedSessionInvites.homeCard.invitedYou', {
                displayName: inviter.displayName,
              })
            : translate('sharedSessionInvites.homeCard.someoneInvitedYou')}
        </Text>
        <Text numberOfLines={1} testID={`${testIDPrefix}-name-${id}`}>
          {sessionName}
        </Text>
      </View>
      <PressableWithFeedback
        accessibilityLabel={translate(
          'sharedSessionInvites.homeCard.declineA11y',
          {sessionName},
        )}
        accessibilityRole={CONST.ROLE.BUTTON}
        // Declining needs the server; offline, the invite stays put.
        disabled={isOffline}
        onPress={() => onAnswer(() => onDecline(invite))}
        // The round button is smaller than a finger; pad its touch area to 44.
        shouldUseAutoHitSlop
        testID={`${testIDPrefix}-decline-${id}`}
        style={[
          styles.roundDeclineButton,
          styles.alignItemsCenter,
          styles.justifyContentCenter,
          isOffline && styles.opacitySemiTransparent,
        ]}>
        <Icon
          src={KirokuIcons.Close}
          width={DECLINE_ICON_SIZE}
          height={DECLINE_ICON_SIZE}
          fill={theme.icon}
        />
      </PressableWithFeedback>
      <Button
        success
        small
        text={translate('sharedSessionInvites.homeCard.join')}
        accessibilityLabel={translate(
          'sharedSessionInvites.homeCard.joinA11y',
          {sessionName},
        )}
        onPress={() => onAnswer(() => Navigation.navigate(invite.route))}
        style={styles.ml2}
        testID={`${testIDPrefix}-accept-${id}`}
      />
    </View>
  );
}

/**
 * The inviters to stack, newest first, each person once: someone who invited
 * the user to two sessions is one avatar, and so are all unknown inviters.
 */
function getStackedInviters(inviters: SessionInviter[]): SessionInviter[] {
  const seen = new Set<string>();
  return inviters.filter(inviter => {
    const key = inviter.userID ?? '';
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/**
 * Invites to friends' live sessions that wait for an answer (RFC §7.2), on
 * Home under the live card and above the calendar. One invite is one compact
 * row with Join and a round decline button. Several fold into one row of the
 * same height, the inviters' avatars stacked, that opens into a row per
 * invite. Adding a drink keeps the top of Home: this never takes more than one
 * row unless the user opens it.
 *
 * Declining takes the invite off at once and brings it back, with a line
 * saying so, if the server refuses. Renders nothing while shared sessions are
 * off or nothing is pending.
 *
 * Invites to join sessions (docs/joined-sessions.md, 4.4) are rows here too,
 * among the others by when they came, while joined sessions are on.
 */
function SessionInvitesCard() {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const isSharedSessionsEnabled = useSharedSessionsEnabled();
  const userData = useCurrentUserData();
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
  const {isOffline} = useNetwork();
  const [isExpanded, setIsExpanded] = useState(false);
  const [failedDeclineID, setFailedDeclineID] = useState<string | null>(null);

  const joinedInvites = usePendingJoinedInvites();
  const sharedInvites = isSharedSessionsEnabled
    ? getPendingSessionInvites(userData?.session_invites)
    : [];
  // Each kind comes newest first; the ones without a time stay last.
  const invites = [
    ...sharedInvites.map(invite =>
      getSharedItem(invite, userData?.timezone?.selected),
    ),
    ...joinedInvites.map(getJoinedItem),
  ].sort((a, b) => (b.invitedAt ?? 0) - (a.invitedAt ?? 0));
  const answerIfSteady = useSteadyPress(invites.map(({id}) => id).join());

  // Inviters are friends, so their profiles are usually here already. Ask for
  // the ones that aren't, once each; until they land the row is generic.
  const requestedInviterIDs = useRef(new Set<string>());
  const missingInviterKey = getMissingInviterIDs(invites, userDataList).join(
    ',',
  );
  useEffect(() => {
    if (!missingInviterKey || isOffline) {
      return;
    }
    const toRequest = missingInviterKey
      .split(',')
      .filter(userID => !requestedInviterIDs.current.has(userID));
    if (toRequest.length === 0) {
      return;
    }
    toRequest.forEach(userID => requestedInviterIDs.current.add(userID));
    Profile.fetchUserProfiles(toRequest).catch(() => undefined);
  }, [missingInviterKey, isOffline]);

  if (invites.length === 0) {
    return null;
  }

  const onDecline = (invite: InviteItem) => {
    setFailedDeclineID(null);
    invite.decline().catch(() => {
      setFailedDeclineID(invite.id);
    });
  };

  const renderRow = (invite: InviteItem) => (
    <InviteRow
      key={invite.id}
      invite={invite}
      userDataList={userDataList}
      isOffline={isOffline}
      onDecline={onDecline}
      onAnswer={answerIfSteady}
    />
  );

  const renderStack = () => {
    const inviters = invites.map(invite =>
      getSessionInviter(invite, userDataList),
    );
    const names = [
      ...new Set(
        inviters.map(
          inviter =>
            inviter.displayName ??
            translate('sharedSessionInvites.homeCard.someone'),
        ),
      ),
    ];
    const toggleLabel = isExpanded
      ? translate('sharedSessionInvites.homeCard.hideInvites')
      : translate('sharedSessionInvites.homeCard.showInvites');
    return (
      <>
        <PressableWithFeedback
          accessibilityLabel={`${translate('sharedSessionInvites.homeCard.count', {count: invites.length})}, ${toggleLabel}`}
          accessibilityRole={CONST.ROLE.BUTTON}
          accessibilityState={{expanded: isExpanded}}
          onPress={() => setIsExpanded(expanded => !expanded)}
          testID="session-invites-card-toggle"
          style={[styles.p3, styles.flexRow, styles.alignItemsCenter]}>
          <StackedAvatars
            avatars={getStackedInviters(inviters)
              .slice(0, MAX_STACKED_AVATARS)
              .map(({userID, photoUrl}) => ({id: userID ?? '', photoUrl}))}
            size={variables.avatarSizeNormal}
            overlap={STACKED_AVATAR_OVERLAP}
            ringColor={theme.cardSoftBG}
          />
          <View style={[styles.flex1, styles.ml3, styles.mr2]}>
            <Text
              style={[
                styles.textLabelSupporting,
                styles.textStrong,
                styles.mb1,
              ]}
              numberOfLines={1}>
              {translate('sharedSessionInvites.homeCard.count', {
                count: invites.length,
              })}
            </Text>
            <Text numberOfLines={1}>{names.join(', ')}</Text>
          </View>
          <Icon
            src={isExpanded ? KirokuIcons.ArrowUp : KirokuIcons.DownArrow}
            width={CHEVRON_SIZE}
            height={CHEVRON_SIZE}
            fill={theme.icon}
          />
        </PressableWithFeedback>
        {isExpanded
          ? invites.map(invite => (
              <React.Fragment key={invite.id}>
                <View style={[styles.mh3, styles.borderTop]} />
                {renderRow(invite)}
              </React.Fragment>
            ))
          : null}
      </>
    );
  };

  const hasFailedDecline =
    !!failedDeclineID && invites.some(invite => invite.id === failedDeclineID);

  return (
    <View
      style={[styles.mt2, styles.cardSoftBG, styles.br3]}
      testID="session-invites-card">
      {invites.length === 1 ? renderRow(invites[0]) : renderStack()}
      {hasFailedDecline ? (
        <Text
          style={[
            styles.textLabelSupporting,
            styles.textDanger,
            styles.ph3,
            styles.pb3,
          ]}
          testID="session-invites-card-error">
          {translate('sharedSessionInvites.homeCard.declineFailed')}
        </Text>
      ) : null}
    </View>
  );
}

SessionInvitesCard.displayName = 'SessionInvitesCard';

export default SessionInvitesCard;
