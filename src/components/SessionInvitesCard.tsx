import React, {useEffect, useRef, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import {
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
import declineSessionInvite from '@userActions/SessionInvite';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSessionId, UserDataList} from '@src/types/onyx';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import Button from './Button';
import Icon from './Icon';
import * as KirokuIcons from './Icon/KirokuIcons';
import {PressableWithFeedback} from './Pressable';
import ProfileImage from './ProfileImage';
import Text from './Text';

const CARD_RADIUS = 12;
const CHEVRON_SIZE = 16;
const DECLINE_ICON_SIZE = 12;
/** How many inviters the collapsed card shows as overlapping avatars. */
const MAX_STACKED_AVATARS = 3;
/** How far each stacked avatar tucks under the one before it. */
const STACKED_AVATAR_OVERLAP = 14;
const STACKED_AVATAR_BORDER = 2;

const localStyles = StyleSheet.create({
  declineButton: {
    width: variables.componentSizeSmall,
    height: variables.componentSizeSmall,
    borderRadius: variables.componentSizeSmall / 2,
  },
});

type InviteRowProps = {
  invite: PendingSessionInvite;
  userDataList: UserDataList | undefined;
  timezone: SelectedTimezone | undefined;
  isOffline: boolean;
  onDecline: (invite: PendingSessionInvite) => void;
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
  timezone,
  isOffline,
  onDecline,
}: InviteRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const inviter = getSessionInviter(invite, userDataList);
  const sessionName = getSessionInviteName(invite, timezone);
  const inviterName =
    inviter.displayName ?? translate('sharedSessionInvites.homeCard.someone');
  const {sessionId} = invite;

  return (
    <View
      style={[styles.p3, styles.flexRow, styles.alignItemsCenter]}
      testID={`session-invite-${sessionId}`}>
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
        <Text numberOfLines={1} testID={`session-invite-name-${sessionId}`}>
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
        onPress={() => onDecline(invite)}
        // The round button is smaller than a finger; pad its touch area to 44.
        shouldUseAutoHitSlop
        testID={`session-invite-decline-${sessionId}`}
        style={[
          localStyles.declineButton,
          styles.alignItemsCenter,
          styles.justifyContentCenter,
          {backgroundColor: theme.buttonDefaultBG},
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
        onPress={() =>
          Navigation.navigate(
            ROUTES.SHARED_SESSION_INVITE_ACCEPT.getRoute(sessionId),
          )
        }
        style={styles.ml2}
        testID={`session-invite-accept-${sessionId}`}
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

type StackedInvitersProps = {
  photoUrls: Array<string | undefined>;
};

/**
 * The first few inviters' avatars, each tucked under the one before and ringed
 * in the card's colour so the overlap reads. Each sits on a filled disc, so an
 * inviter without a photo still shows as a round avatar in the stack.
 */
function StackedInviters({photoUrls}: StackedInvitersProps) {
  const theme = useTheme();
  const styles = useThemeStyles();
  return (
    <View style={styles.flexRow}>
      {photoUrls.map((photoUrl, index) => (
        <View
          // A fixed, short list that never reorders while shown.
          // eslint-disable-next-line react/no-array-index-key
          key={`stacked-inviter-${index}`}
          style={[
            {
              marginLeft: index === 0 ? 0 : -STACKED_AVATAR_OVERLAP,
              zIndex: photoUrls.length - index,
              borderRadius:
                (variables.avatarSizeNormal + 2 * STACKED_AVATAR_BORDER) / 2,
              borderWidth: STACKED_AVATAR_BORDER,
              borderColor: theme.cardSoftBG,
              backgroundColor: theme.buttonDefaultBG,
              overflow: 'hidden',
            },
          ]}>
          <ProfileImage photoUrl={photoUrl} style={styles.avatarNormal} />
        </View>
      ))}
    </View>
  );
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
  const [failedDeclineID, setFailedDeclineID] =
    useState<DrinkingSessionId | null>(null);

  const invites = isSharedSessionsEnabled
    ? getPendingSessionInvites(userData?.session_invites)
    : [];
  const timezone = userData?.timezone?.selected;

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

  const onDecline = (invite: PendingSessionInvite) => {
    setFailedDeclineID(null);
    declineSessionInvite(invite).catch(() => {
      setFailedDeclineID(invite.sessionId);
    });
  };

  const renderRow = (invite: PendingSessionInvite) => (
    <InviteRow
      key={invite.sessionId}
      invite={invite}
      userDataList={userDataList}
      timezone={timezone}
      isOffline={isOffline}
      onDecline={onDecline}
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
          <StackedInviters
            photoUrls={getStackedInviters(inviters)
              .slice(0, MAX_STACKED_AVATARS)
              .map(inviter => inviter.photoUrl)}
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
              <React.Fragment key={invite.sessionId}>
                <View style={[styles.mh3, styles.borderTop]} />
                {renderRow(invite)}
              </React.Fragment>
            ))
          : null}
      </>
    );
  };

  const hasFailedDecline =
    !!failedDeclineID &&
    invites.some(invite => invite.sessionId === failedDeclineID);

  return (
    <View
      style={[
        styles.mt2,
        {backgroundColor: theme.cardSoftBG, borderRadius: CARD_RADIUS},
      ]}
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
