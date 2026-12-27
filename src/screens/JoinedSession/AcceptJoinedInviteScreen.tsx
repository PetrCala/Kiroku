import type {StackScreenProps} from '@react-navigation/stack';
import React, {useRef, useState} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Button from '@components/Button';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import EveningChoice from '@components/JoinedSession/EveningChoice';
import type {Evening} from '@components/JoinedSession/EveningChoice';
import JoinedJoinActions from '@components/JoinedSession/JoinedJoinActions';
import {useUserData} from '@components/OnyxProvider';
import JoinSessionHeader from '@components/SharedSession/JoinSessionHeader';
import JoinSessionLayout from '@components/SharedSession/JoinSessionLayout';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useDayStartHour from '@hooks/useDayStartHour';
import useJoinedJoin from '@hooks/useJoinedJoin';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import useLocalize from '@hooks/useLocalize';
import useMissingProfiles from '@hooks/useMissingProfiles';
import useOwnLiveSession from '@hooks/useOwnLiveSession';
import useSessionsForInvite from '@hooks/useSessionsForInvite';
import useThemeStyles from '@hooks/useThemeStyles';
import useToday from '@hooks/useToday';
import formatSessionDay from '@libs/formatSessionDay';
import getJoinedErrorTextPath from '@libs/JoinedErrorText';
import type {JoinedFailureKind} from '@libs/JoinedErrorText';
import {getPendingJoinedInvites, isLiveInvite} from '@libs/JoinedSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {AuthScreensParamList} from '@libs/Navigation/types';
import {
  getInvitedSession,
  getJoinedInviteName,
  getSessionInviter,
} from '@libs/SessionInviteUtils';
import {isSessionPrivate} from '@libs/SessionVisibility';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import {
  acceptJoinedInvite,
  declineJoinedInvite,
} from '@userActions/JoinedSession';
import {navigateToJoinedSession} from '@userActions/SharedSessionJoin';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {JoinedInvite, JoinedSessionId} from '@src/types/onyx';

type AcceptJoinedInviteScreenProps = StackScreenProps<
  AuthScreensParamList,
  typeof SCREENS.JOINED_SESSION_INVITE_ACCEPT
>;

type InviteAnswerProps = {
  invite: JoinedInvite;

  /** Now, as of opening the screen */
  now: number;

  /** Called once an answer is on its way, and when it came to nothing */
  onAnswering: (isAnswering: boolean) => void;

  /** Called when it turned out there's nothing left to answer */
  onGone: () => void;

  /** Go back to where the invite was opened from */
  onBack: () => void;
};

/**
 * An invite that can be answered. While people are out it asks what joining by
 * their code does. Once the evening is over it asks which of the user's own
 * sessions was it, and offers to add one when they logged nothing.
 */
function InviteAnswer({
  invite,
  now,
  onAnswering,
  onGone,
  onBack,
}: InviteAnswerProps) {
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const today = useToday();
  const userData = useCurrentUserData();
  const userDataList = useUserData();
  const joinedID = invite.joined_id;
  useMissingProfiles([invite.invited_by]);

  // Whether anybody is out is a guess from when the invite was sent, until the
  // server says otherwise: it adds no past evening while somebody still is, and
  // starts no session once nobody is.
  const [isAnybodyOut, setIsAnybodyOut] = useState<boolean>();
  const isLive = isAnybodyOut ?? isLiveInvite(invite, now);
  const liveSession = useOwnLiveSession();
  const candidates = useSessionsForInvite(invite, now);
  const [picked, setPicked] = useState<Evening>();
  // The closest one until the user says otherwise. A private one only when
  // there's no other: nobody would see them together.
  const isPickedHere =
    picked === 'new' ||
    candidates.some(({sessionId}) => sessionId === picked?.sessionId);
  const likeliest =
    candidates.find(({session}) => !isSessionPrivate(session)) ?? candidates[0];
  const closest: Evening = likeliest ? {sessionId: likeliest.sessionId} : 'new';
  const evening = picked && isPickedHere ? picked : closest;
  const pickedSession =
    evening === 'new'
      ? undefined
      : candidates.find(({sessionId}) => sessionId === evening.sessionId)
          ?.session;

  const getAcceptance = () => {
    if (isLive) {
      return {};
    }
    if (evening !== 'new') {
      return evening;
    }
    return {
      evening: {
        start_time: invite.start_time,
        end_time: invite.end_time,
        timezone:
          invite.timezone ??
          userData?.timezone?.selected ??
          getDeviceTimezone(),
      },
    };
  };

  const flow = useJoinedJoin({
    send: options => {
      onAnswering(true);
      return acceptJoinedInvite(joinedID, {
        ...getAcceptance(),
        ...options,
      }).then(result => {
        if (result.kind === 'not_found') {
          onGone();
        } else if (result.kind !== 'ok') {
          onAnswering(false);
        }
        if (result.kind === 'joined_still_live') {
          setIsAnybodyOut(true);
        }
        if (isLive && result.kind === 'session_ended') {
          // The question about a past evening takes over, with nothing to say.
          setIsAnybodyOut(false);
          return undefined;
        }
        return result;
      });
    },
    ownSession: isLive ? liveSession : pickedSession,
    targetJoinedID: joinedID,
  });

  const [isDeclining, setIsDeclining] = useState(false);
  // Set at once, so a second tap before the next render sends nothing.
  const isDecliningRef = useRef(false);
  const [declineFailure, setDeclineFailure] = useState<JoinedFailureKind>();
  const decline = () => {
    if (isDecliningRef.current) {
      return;
    }
    isDecliningRef.current = true;
    setIsDeclining(true);
    setDeclineFailure(undefined);
    onAnswering(true);
    declineJoinedInvite(joinedID).then(({kind}) => {
      // Gone already is as good as declined.
      if (kind === 'ok' || kind === 'not_found') {
        onBack();
        return;
      }
      isDecliningRef.current = false;
      setIsDeclining(false);
      setDeclineFailure(kind);
      onAnswering(false);
    });
  };

  const inviter = getSessionInviter(invite, userDataList);
  const inviterDayStartHour = useDayStartHour(
    userDataList?.[invite.invited_by]?.preferences,
  );
  const lines = [
    inviter.displayName
      ? translate('sharedSessionJoin.invite.invitedYou', {
          displayName: inviter.displayName,
        })
      : translate('sharedSessionJoin.invite.invitedYouGeneric'),
  ];
  if (!isLive) {
    lines.push(
      formatSessionDay(
        getInvitedSession(invite),
        inviterDayStartHour,
        today,
        translate,
        preferredLocale,
      ),
    );
  }

  const renderQuestion = () => {
    const explanationStyle = [styles.textNormal, styles.textAlignCenter];
    if (isLive) {
      return (
        <>
          <Text style={explanationStyle} testID="joined-join-explain">
            {translate('joinedSession.join.keepsYours', {
              displayName: inviter.displayName,
            })}
          </Text>
          {liveSession ? null : (
            <Text
              style={[explanationStyle, styles.mt3]}
              testID="joined-join-starts">
              {translate('joinedSession.join.startsYours')}
            </Text>
          )}
        </>
      );
    }
    if (candidates.length === 0) {
      return (
        <Text style={explanationStyle} testID="joined-evening-none">
          {translate('joinedSession.join.noSession')}
        </Text>
      );
    }
    return (
      <View style={styles.w100}>
        <Text style={[explanationStyle, styles.textStrong, styles.mb3]}>
          {translate('joinedSession.join.which')}
        </Text>
        <EveningChoice
          sessions={candidates}
          value={evening}
          onChange={value => {
            setPicked(value);
            flow.clearFailure();
          }}
          isDisabled={flow.isJoining || isDeclining}
        />
      </View>
    );
  };

  return (
    <JoinSessionLayout
      testID={AcceptJoinedInviteScreen.displayName}
      title={translate('sharedSessionJoin.invite.title')}
      onBack={onBack}
      footer={
        <JoinedJoinActions
          flow={flow}
          joinText={translate(
            isLive || evening !== 'new'
              ? 'sharedSessionJoin.join'
              : 'joinedSession.join.addEvening',
          )}
          secondaryText={translate('sharedSessionJoin.invite.decline')}
          onSecondaryPress={decline}
          isSecondaryLoading={isDeclining}
          secondaryTestID="joined-invite-decline"
          secondaryErrorMessage={
            declineFailure
              ? translate(getJoinedErrorTextPath(declineFailure, 'join'))
              : undefined
          }
        />
      }>
      <JoinSessionHeader
        photoUrl={inviter.photoUrl}
        isHost={false}
        title={getJoinedInviteName(
          invite,
          inviterDayStartHour,
          preferredLocale,
        )}
        lines={lines}
        startTime={isLive ? invite.start_time : undefined}
      />
      {renderQuestion()}
    </JoinSessionLayout>
  );
}

type InviteContentProps = {
  joinedID: JoinedSessionId;
};

/** The invite, or why there's none to answer. */
function InviteContent({joinedID}: InviteContentProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const userData = useCurrentUserData();
  const sessions = useCurrentUserDrinkingSessions();
  const [isLoadingApp] = useOnyx(ONYXKEYS.IS_LOADING_APP);
  const [now] = useState(() => Date.now());
  const [isAnswering, setIsAnswering] = useState(false);
  const [isGone, setIsGone] = useState(false);
  const invite = getPendingJoinedInvites(userData?.joined_invites, now).find(
    ({joined_id: id}) => id === joinedID,
  );
  // The answer drops the invite before the screen moves on; keep showing it
  // meanwhile.
  const [heldInvite, setHeldInvite] = useState(invite);
  if (invite && invite.invited_at !== heldInvite?.invited_at) {
    setHeldInvite(invite);
  }
  const shownInvite = invite ?? (isAnswering ? heldInvite : undefined);
  const goBack = () => Navigation.goBack(ROUTES.HOME);

  if (shownInvite && !isGone) {
    return (
      <InviteAnswer
        invite={shownInvite}
        now={now}
        onAnswering={setIsAnswering}
        onGone={() => setIsGone(true)}
        onBack={goBack}
      />
    );
  }

  // Answered on another device, or joined by the code: show the way there.
  const [ownSessionId, ownSession] =
    Object.entries(sessions ?? {}).find(
      ([, session]) => session?.joined_id === joinedID,
    ) ?? [];
  const openOwn = () => {
    if (ownSessionId && ownSession?.ongoing) {
      navigateToJoinedSession(ownSessionId, true);
      return;
    }
    Navigation.navigate(ROUTES.JOINED_SESSION.getRoute(joinedID));
  };

  return (
    <JoinSessionLayout
      testID={AcceptJoinedInviteScreen.displayName}
      title={translate('sharedSessionJoin.invite.title')}
      onBack={goBack}>
      {/* A push can open the app right here, before its data is in. */}
      {isLoadingApp && !isGone && !ownSessionId ? (
        <View testID="joined-invite-loading">
          <FlexibleLoadingIndicator />
        </View>
      ) : (
        <View
          style={[styles.w100, styles.alignItemsCenter]}
          testID="joined-invite-gone">
          <Text style={[styles.headerText, styles.textAlignCenter, styles.mb3]}>
            {translate('sharedSessionJoin.invite.goneTitle')}
          </Text>
          <Text style={[styles.textNormal, styles.textAlignCenter]}>
            {translate('joinedSession.join.inviteGone')}
          </Text>
          {ownSessionId ? (
            <Button
              large
              text={translate('joinedSession.people.showEverybody')}
              onPress={openOwn}
              style={[styles.w100, styles.mt5]}
              testID="joined-invite-open"
            />
          ) : null}
        </View>
      )}
    </JoinSessionLayout>
  );
}

/**
 * An invite to join sessions (`joined-invite/<joinedId>`, docs/joined-sessions.md
 * 4.4), from Home, the notification center or a push. Behind `JOINED_SESSIONS`:
 * with it off the route shows the not-found view.
 */
function AcceptJoinedInviteScreen({route}: AcceptJoinedInviteScreenProps) {
  const isEnabled = useJoinedSessionsEnabled();
  const {auth} = useFirebase();
  const joinedID = route.params?.joinedId;
  if (!isEnabled || !auth?.currentUser?.uid || !joinedID) {
    return <NotFoundScreen />;
  }
  return (
    // Keyed on the link: another invite opened over this screen only changes
    // its params, and nothing from the first may carry over.
    <InviteContent key={joinedID} joinedID={joinedID} />
  );
}

AcceptJoinedInviteScreen.displayName = 'AcceptJoinedInviteScreen';

export default AcceptJoinedInviteScreen;
