import type {StackScreenProps} from '@react-navigation/stack';
import React, {useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import {useUserData} from '@components/OnyxProvider';
import JoinSessionActions from '@components/SharedSession/JoinSessionActions';
import JoinSessionHeader from '@components/SharedSession/JoinSessionHeader';
import JoinSessionLayout from '@components/SharedSession/JoinSessionLayout';
import JoinSessionPanel from '@components/SharedSession/JoinSessionPanel';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useLocalize from '@hooks/useLocalize';
import useMissingProfiles from '@hooks/useMissingProfiles';
import useOpenSessionWhenMember from '@hooks/useOpenSessionWhenMember';
import useSharedSessionJoin from '@hooks/useSharedSessionJoin';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useThemeStyles from '@hooks/useThemeStyles';
import {getPushIDTime} from '@libs/PushIDUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {AuthScreensParamList} from '@libs/Navigation/types';
import {
  getInvitedSessionName,
  isKnownInviter,
} from '@libs/SharedSessionJoinUtils';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import * as Nearby from '@userActions/Nearby';
import * as SharedSession from '@userActions/SharedSession';
import type {SharedSessionErrorKind} from '@userActions/SharedSession';
import {openJoinedSession} from '@userActions/SharedSessionJoin';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {DrinkingSessionId, SessionInvite} from '@src/types/onyx';

type AcceptSessionInviteScreenProps = StackScreenProps<
  AuthScreensParamList,
  typeof SCREENS.SHARED_SESSION_INVITE_ACCEPT
>;

type InviteContentProps = {
  /** The session the invite is for */
  sessionId: DrinkingSessionId;

  /** The signed-in user */
  currentUserID: string;
};

/**
 * A friend's invite to a shared session (RFC §7.2, "Not there yet"), from
 * `userDataList[uid].session_invites[sessionId]`. Accepting is a join, with
 * the same friendship confirmation and choice for the user's own live
 * session as joining by code; declining drops the invite.
 *
 * The invite names the host by `host_uid`. The screen loads their profile when
 * the device doesn't hold it, and names them from the start, like joining by
 * code. While that first load runs, a friendship can't be agreed to yet.
 *
 * Without `host_uid` (an older invite, or a host the server may not show), the
 * screen can't tell whether joining makes the user friends with someone new:
 * it accepts, and when the server answers 428 it shows the confirmation in
 * general words ("you and the host").
 */
function InviteContent({sessionId, currentUserID}: InviteContentProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const userData = useCurrentUserData();
  const userDataList = useUserData();
  const storedSessions = useCurrentUserDrinkingSessions();
  const invite = userData?.session_invites?.[sessionId];

  // The answer to an accept or decline drops the invite before the screen
  // moves on; keep showing it meanwhile.
  const [heldInvite, setHeldInvite] = useState<SessionInvite | undefined>(
    invite,
  );
  if (invite && invite !== heldInvite) {
    setHeldInvite(invite);
  }

  const [isDeclining, setIsDeclining] = useState(false);
  // Set at once, so a second tap before the next render sends nothing.
  const isDecliningRef = useRef(false);
  const [declineError, setDeclineError] = useState<SharedSessionErrorKind>();

  const hostID = (invite ?? heldInvite)?.host_uid;
  const isFriendsWithHost = hostID
    ? hostID === currentUserID || !!userData?.friends?.[hostID]
    : undefined;
  const {pendingIDs} = useMissingProfiles(hostID ? [hostID] : []);
  const isHostNamePending = !!hostID && pendingIDs.has(hostID);
  const flow = useSharedSessionJoin({
    target: invite ? {inviteSessionId: sessionId} : undefined,
    isFriendsWithHost,
    joiningSessionId: sessionId,
  });

  const shownInvite =
    invite ?? (flow.isJoining || isDeclining ? heldInvite : undefined);

  // Already in the session (accepted on another device, or joined by its
  // code): open it instead.
  const stored = storedSessions?.[sessionId];
  const isMember = stored?.shared === true && stored.ongoing === true;
  const isOpeningOwn = useOpenSessionWhenMember(
    isMember && !flow.isJoining && !isDeclining,
    () =>
      openJoinedSession(sessionId).then(isOpen => ({
        sessionId,
        isOpen,
      })),
  );

  const goBack = () => Navigation.goBack(ROUTES.HOME);

  const decline = () => {
    if (isDecliningRef.current) {
      return;
    }
    isDecliningRef.current = true;
    setIsDeclining(true);
    setDeclineError(undefined);
    Nearby.answerInviteFrom(
      shownInvite?.invited_by,
      () => SharedSession.respondToSessionInvite(sessionId, {accept: false}),
      // Too late, but still a no.
      error => SharedSession.getSharedSessionErrorKind(error) === 'not_found',
    )
      .then(goBack)
      .catch((error: unknown) => {
        isDecliningRef.current = false;
        setIsDeclining(false);
        setDeclineError(SharedSession.getSharedSessionErrorKind(error));
      });
  };

  const renderMessage = (message: string) => (
    <Text style={[styles.textNormal, styles.textAlignCenter]}>{message}</Text>
  );

  const renderGone = () => (
    <View
      style={[styles.w100, styles.alignItemsCenter]}
      testID="shared-session-invite-gone">
      <Text style={[styles.headerText, styles.textAlignCenter, styles.mb3]}>
        {translate('sharedSessionJoin.invite.goneTitle')}
      </Text>
      {renderMessage(translate('sharedSessionJoin.invite.gone'))}
    </View>
  );

  // What scrolls, and the buttons fixed under it while the invite shows.
  const renderContent = (): {body: ReactNode; footer?: ReactNode} => {
    if (isOpeningOwn) {
      return {
        body: (
          <View
            style={styles.alignItemsCenter}
            testID="shared-session-join-opening">
            <FlexibleLoadingIndicator />
            {renderMessage(translate('sharedSessionJoin.opening'))}
          </View>
        ),
      };
    }
    if (
      !shownInvite ||
      flow.errorKind === 'not_found' ||
      declineError === 'not_found'
    ) {
      return {body: renderGone()};
    }
    const inviterID = shownInvite.invited_by;
    const inviterProfile = userDataList?.[inviterID]?.profile;
    const inviterName = isKnownInviter(inviterID, inviterProfile?.display_name)
      ? inviterProfile?.display_name.trim()
      : undefined;
    const hostProfile = hostID ? userDataList?.[hostID]?.profile : undefined;
    // Without a name the panel says "the host" instead of "Unknown".
    const hostName = (hostProfile?.display_name ?? '').trim() || undefined;
    const sessionName =
      getInvitedSessionName(shownInvite, userData?.timezone?.selected) ??
      translate('sharedSessionJoin.invite.title');
    const lines = [
      inviterName
        ? translate('sharedSessionJoin.invite.invitedYou', {
            displayName: inviterName,
          })
        : translate('sharedSessionJoin.invite.invitedYouGeneric'),
    ];
    if (hostID && hostID !== inviterID && hostName) {
      lines.push(
        translate('sharedSessionJoin.hostedBy', {displayName: hostName}),
      );
    }
    let declineErrorMessage: string | undefined;
    if (declineError) {
      declineErrorMessage = translate(
        declineError === 'offline'
          ? 'common.thisFeatureRequiresInternet'
          : 'sharedSessionJoin.error.generic',
      );
    }
    return {
      body: (
        <>
          <JoinSessionHeader
            photoUrl={inviterName ? inviterProfile?.photo_url : undefined}
            isHost={!!inviterName && inviterID === hostID}
            title={
              flow.shouldConfirmFriendship
                ? translate('sharedSessionJoin.confirmTitle', {sessionName})
                : sessionName
            }
            lines={lines}
            startTime={getPushIDTime(sessionId)}
          />
          <JoinSessionPanel
            flow={flow}
            hostName={hostName}
            isHostNamePending={isHostNamePending}
          />
        </>
      ),
      footer: (
        <JoinSessionActions
          flow={flow}
          hostName={hostName}
          isHostNamePending={isHostNamePending}
          secondaryText={translate('sharedSessionJoin.invite.decline')}
          onSecondaryPress={decline}
          isSecondaryLoading={isDeclining}
          secondaryTestID="shared-session-invite-decline"
          secondaryErrorMessage={declineErrorMessage}
        />
      ),
    };
  };

  const {body, footer} = renderContent();

  return (
    <JoinSessionLayout
      testID={AcceptSessionInviteScreen.displayName}
      title={translate('sharedSessionJoin.invite.title')}
      onBack={goBack}
      footer={footer}>
      {body}
    </JoinSessionLayout>
  );
}

/**
 * Accept or decline a pending invite to a shared session
 * (`session-invite/<sessionId>`), behind `SHARED_SESSIONS`: with it off the
 * route shows the not-found view.
 */
function AcceptSessionInviteScreen({route}: AcceptSessionInviteScreenProps) {
  const isEnabled = useSharedSessionsEnabled();
  const {auth} = useFirebase();
  const currentUserID = auth?.currentUser?.uid;
  const sessionId = route.params?.sessionId;
  if (!isEnabled || !currentUserID || !sessionId) {
    return <NotFoundScreen />;
  }
  return (
    // Keyed on the session: another invite opened over this screen only
    // changes its params, and nothing from the first may carry over.
    <InviteContent
      key={sessionId}
      sessionId={sessionId}
      currentUserID={currentUserID}
    />
  );
}

AcceptSessionInviteScreen.displayName = 'AcceptSessionInviteScreen';

export default AcceptSessionInviteScreen;
