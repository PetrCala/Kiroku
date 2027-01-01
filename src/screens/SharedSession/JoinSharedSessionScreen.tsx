import type {StackScreenProps} from '@react-navigation/stack';
import React, {useEffect, useState} from 'react';
import type {ComponentProps, ReactNode} from 'react';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Button from '@components/Button';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import JoinSessionActions from '@components/SharedSession/JoinSessionActions';
import JoinSessionHeader from '@components/SessionJoin/JoinSessionHeader';
import JoinSessionLayout from '@components/SessionJoin/JoinSessionLayout';
import JoinSessionPanel from '@components/SharedSession/JoinSessionPanel';
import InviteAppDownloadButtons from '@components/Social/InviteAppDownloadButtons';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useLocalize from '@hooks/useLocalize';
import useOpenSessionWhenMember from '@hooks/useOpenSessionWhenMember';
import useSharedSessionJoin from '@hooks/useSharedSessionJoin';
import useSharedSessionPreview from '@hooks/useSharedSessionPreview';
import useSessionCodesEnabled from '@hooks/useSessionCodesEnabled';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import type {PublicScreensParamList} from '@libs/Navigation/types';
import type {SessionErrorKind} from '@libs/SessionErrorKind';
import {getDefaultSessionName} from '@libs/SessionName';
import {
  findJoinedSessionForCode,
  findSessionOfPreview,
} from '@libs/SharedSessionJoinUtils';
import {normalizeJoinCode} from '@libs/SessionJoinCode';
import JoinJoinedSession, {
  JoinedPreviewHeader,
} from '@screens/JoinedSession/JoinJoinedSession';
import * as FriendInvite from '@userActions/FriendInvite';
import {openJoinedSession} from '@userActions/SessionJoin';
import {joinAndOpenSharedSession} from '@userActions/SharedSessionJoin';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {SharedSessionPreview} from '@src/types/onyx';

type JoinSharedSessionScreenProps = StackScreenProps<
  PublicScreensParamList,
  typeof SCREENS.SHARED_SESSION_JOIN
>;

/** The session's name: what the host typed, or the generated default. */
function getPreviewName(preview: SharedSessionPreview): string {
  const typed = preview.name?.trim();
  if (typed) {
    return typed;
  }
  return getDefaultSessionName(
    {
      start_time: preview.start_time,
      timezone: preview.timezone,
      ongoing: true,
      type: CONST.SESSION.TYPES.LIVE,
    },
    // The preview doesn't say when the host's day starts.
    CONST.DAY_BOUNDARY.MIDNIGHT,
  );
}

/** The host's name, or `undefined` when their profile has none. */
function getHostName(preview: SharedSessionPreview): string | undefined {
  const name = preview.host.profile.display_name?.trim();
  if (!name) {
    return undefined;
  }
  return name;
}

type JoinLayoutProps = Pick<
  ComponentProps<typeof JoinSessionLayout>,
  'onBack' | 'children' | 'footer'
>;

/** The Join screen's frame, the same in every state. */
function JoinLayout({onBack, children, footer}: JoinLayoutProps) {
  const {translate} = useLocalize();
  return (
    <JoinSessionLayout
      testID={JoinSharedSessionScreen.displayName}
      title={translate('sharedSessionJoin.title')}
      onBack={onBack}
      footer={footer}>
      {children}
    </JoinSessionLayout>
  );
}

/** A plain centred line of text. */
function Message({text}: {text: string}) {
  const styles = useThemeStyles();
  return (
    <Text style={[styles.textNormal, styles.textAlignCenter]}>{text}</Text>
  );
}

type NotFoundProps = {
  /** Offer typing a code instead, which only a signed-in user can */
  canEnterCode: boolean;
};

/** A code that leads nowhere: a mistyped code, or a session that ended. */
function NotFound({canEnterCode}: NotFoundProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  return (
    <View
      style={[styles.w100, styles.alignItemsCenter]}
      testID="shared-session-join-not-found">
      <Text style={[styles.headerText, styles.textAlignCenter, styles.mb3]}>
        {translate('sharedSessionJoin.notFoundTitle')}
      </Text>
      <Message text={translate('sharedSessionJoin.notFound')} />
      {canEnterCode ? (
        <Button
          success
          large
          text={translate('sharedSessionJoin.enterCode')}
          onPress={() => Navigation.navigate(ROUTES.SHARED_SESSION_JOIN_CODE)}
          style={[styles.w100, styles.mt5]}
          testID="shared-session-join-enter-code"
        />
      ) : null}
    </View>
  );
}

type PreviewStatusProps = {
  /** The normalized code, if the link held one */
  code: string | undefined;

  /** Why loading failed, if it did */
  loadError: SessionErrorKind | undefined;

  /** Whether the device is offline */
  isOffline: boolean;

  /** Load the preview again */
  onRetry: () => void;

  /** Offer typing a code on a dead one */
  canEnterCode: boolean;
};

/** What the screen shows until the preview is in. */
function PreviewStatus({
  code,
  loadError,
  isOffline,
  onRetry,
  canEnterCode,
}: PreviewStatusProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  if (!code || loadError === 'not_found') {
    return <NotFound canEnterCode={canEnterCode} />;
  }
  if (isOffline) {
    return <Message text={translate('common.thisFeatureRequiresInternet')} />;
  }
  if (loadError) {
    return (
      <>
        <Message
          text={translate(
            loadError === 'rate_limited'
              ? 'sharedSessionJoin.error.rateLimited'
              : 'sharedSessionJoin.error.couldNotLoad',
          )}
        />
        <Button
          large
          text={translate('sharedSessionJoin.tryAgain')}
          onPress={onRetry}
          style={[styles.w100, styles.mt5]}
          testID="shared-session-join-retry"
        />
      </>
    );
  }
  return <FlexibleLoadingIndicator />;
}

type SignedInJoinProps = {
  /** The code from the link, as it came */
  rawCode: string | undefined;

  /** The signed-in user */
  currentUserID: string;
};

/**
 * Joining by code, signed in (RFC §7.3): the session's preview, then the
 * friendship confirmation when the user and the host aren't friends yet, the
 * choice for the user's own live session, and the join, which opens the
 * session's live screen. A member of the session goes straight to it.
 */
function SignedInJoin({rawCode, currentUserID}: SignedInJoinProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const userData = useCurrentUserData();
  const [sharedSessions] = useOnyx(ONYXKEYS.COLLECTION.SHARED_SESSION);
  const storedSessions = useCurrentUserDrinkingSessions();
  const [pendingInvite] = useOnyx(ONYXKEYS.PENDING_FRIEND_INVITE);
  const areSharedSessionsOn = useSharedSessionsEnabled();
  const [hasCodeDied, setHasCodeDied] = useState(false);
  const code = normalizeJoinCode(rawCode);
  const {preview, joinedPreview, loadError, isOffline, retry} =
    useSharedSessionPreview(code);

  const hostID = preview?.host.userID;
  const isHost = !!hostID && hostID === currentUserID;
  const memberSessionId = code
    ? findJoinedSessionForCode(code, currentUserID, sharedSessions)
    : undefined;
  const isMember = isHost || !!memberSessionId;
  const isFriendsWithHost = hostID
    ? isHost || !!userData?.friends?.[hostID]
    : undefined;

  const flow = useSharedSessionJoin({
    target: code ? {code} : undefined,
    isFriendsWithHost,
    joiningSessionId:
      memberSessionId ??
      findSessionOfPreview(preview, storedSessions, sharedSessions),
  });

  // The link was opened signed out and the user is here now: the stash has
  // done its job. A stash for another link stays for the guard.
  const isPendingHere =
    pendingInvite?.kind === CONST.FRIEND_INVITE.PENDING_KIND.SESSION &&
    !!code &&
    normalizeJoinCode(pendingInvite.code) === code;
  useEffect(() => {
    if (!isPendingHere) {
      return;
    }
    FriendInvite.clearPendingInvite();
  }, [isPendingHere]);

  // Already in the session (its host, or a member this device knows of): open
  // it instead of asking again. A repeated join is a success that changes
  // nothing on the server, so a host without the session here asks for it
  // that way. If that fails, the screen offers the join as usual.
  const isOpeningOwn = useOpenSessionWhenMember(
    !!code && !!preview && isMember && !flow.isJoining,
    () =>
      memberSessionId
        ? openJoinedSession(memberSessionId).then(isOpen => ({
            sessionId: memberSessionId,
            isOpen,
          }))
        : joinAndOpenSharedSession({code: code ?? ''}),
  );

  const goBack = () => Navigation.goBack(ROUTES.HOME);

  // What scrolls, and the buttons fixed under it while the join is offered.
  const renderPreview = (
    sessionPreview: SharedSessionPreview,
  ): {body: ReactNode; footer?: ReactNode} => {
    if (flow.errorKind === 'not_found') {
      return {body: <NotFound canEnterCode />};
    }
    if (isOpeningOwn) {
      return {
        body: (
          <View
            style={styles.alignItemsCenter}
            testID="shared-session-join-opening">
            <FlexibleLoadingIndicator />
            <Message text={translate('sharedSessionJoin.opening')} />
          </View>
        ),
      };
    }
    const sessionName = getPreviewName(sessionPreview);
    // Without a name the panel says "the host" instead of "Unknown".
    const hostName = getHostName(sessionPreview);
    return {
      body: (
        <>
          <JoinSessionHeader
            photoUrl={sessionPreview.host.profile.photo_url}
            isHost
            title={
              flow.shouldConfirmFriendship
                ? translate('sharedSessionJoin.confirmTitle', {sessionName})
                : sessionName
            }
            lines={[
              translate('sharedSessionJoin.hostedBy', {
                displayName: hostName ?? translate('common.unknown'),
              }),
            ]}
            startTime={sessionPreview.start_time}
            memberCount={sessionPreview.member_count}
          />
          <JoinSessionPanel flow={flow} hostName={hostName} />
        </>
      ),
      footer: (
        <JoinSessionActions
          flow={flow}
          hostName={hostName}
          secondaryText={translate('common.cancel')}
          onSecondaryPress={goBack}
          secondaryTestID="shared-session-join-cancel"
        />
      ),
    };
  };

  if (joinedPreview && code && !hasCodeDied) {
    return (
      <JoinJoinedSession
        testID={JoinSharedSessionScreen.displayName}
        code={code}
        preview={joinedPreview}
        onBack={goBack}
        onNotFound={() => setHasCodeDied(true)}
      />
    );
  }

  if (preview && !areSharedSessionsOn) {
    return <JoinUnavailable onBack={goBack} />;
  }

  if (!preview) {
    return (
      <JoinLayout onBack={goBack}>
        <PreviewStatus
          code={code}
          loadError={hasCodeDied ? 'not_found' : loadError}
          isOffline={isOffline}
          onRetry={retry}
          canEnterCode
        />
      </JoinLayout>
    );
  }

  const {body, footer} = renderPreview(preview);
  return (
    <JoinLayout onBack={goBack} footer={footer}>
      {body}
    </JoinLayout>
  );
}

type SignedOutJoinProps = {
  /** The code from the link, as it came */
  rawCode: string | undefined;
};

/**
 * Joining by code, signed out (web visitors, and the app before sign-in): the
 * session's public preview and "Sign in to join". The code is kept through
 * sign-in and onboarding, and `PendingFriendInviteGuard` brings the user back
 * here to join. On web the store buttons offer the app as well.
 */
function SignedOutJoin({rawCode}: SignedOutJoinProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const areSharedSessionsOn = useSharedSessionsEnabled();
  const code = normalizeJoinCode(rawCode);
  const {preview, joinedPreview, loadError, isOffline, retry} =
    useSharedSessionPreview(code);

  useEffect(() => {
    if (!code) {
      return;
    }
    FriendInvite.stashPendingInvite(
      code,
      CONST.FRIEND_INVITE.PENDING_KIND.SESSION,
    );
  }, [code]);

  const goBack = () => Navigation.goBack();

  if (preview && !areSharedSessionsOn) {
    return <JoinUnavailable onBack={goBack} />;
  }

  if (!preview && !joinedPreview) {
    return (
      <JoinLayout onBack={goBack}>
        <PreviewStatus
          code={code}
          loadError={loadError}
          isOffline={isOffline}
          onRetry={retry}
          canEnterCode={false}
        />
      </JoinLayout>
    );
  }

  return (
    <JoinLayout onBack={goBack}>
      {joinedPreview ? <JoinedPreviewHeader preview={joinedPreview} /> : null}
      {preview ? (
        <JoinSessionHeader
          photoUrl={preview.host.profile.photo_url}
          isHost
          title={getPreviewName(preview)}
          lines={[
            translate('sharedSessionJoin.hostedBy', {
              displayName: getHostName(preview) ?? translate('common.unknown'),
            }),
          ]}
          startTime={preview.start_time}
          memberCount={preview.member_count}
        />
      ) : null}
      <Button
        success
        large
        text={translate('sharedSessionJoin.signInToJoin')}
        onPress={() => Navigation.navigate(ROUTES.AUTH)}
        style={styles.w100}
        testID="shared-session-join-sign-in"
      />
      <Text
        style={[
          styles.textLabelSupporting,
          styles.textAlignCenter,
          styles.mt2,
        ]}>
        {translate('sharedSessionJoin.signInHint')}
      </Text>
      <InviteAppDownloadButtons />
    </JoinLayout>
  );
}

type JoinUnavailableProps = {
  /** Where the header's back button goes */
  onBack: () => void;
};

/** With the feature behind the link off: say so, instead of a dead end. */
function JoinUnavailable({onBack}: JoinUnavailableProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  return (
    <JoinLayout onBack={onBack}>
      <View
        style={[styles.w100, styles.alignItemsCenter]}
        testID="shared-session-join-unavailable">
        <Text style={[styles.headerText, styles.textAlignCenter, styles.mb3]}>
          {translate('sharedSessionJoin.unavailableTitle')}
        </Text>
        <Message text={translate('sharedSessionJoin.unavailable')} />
      </View>
    </JoinLayout>
  );
}

/**
 * Target of a shared session's join link (`s/<code>`, also what its QR code
 * encodes), registered in both root stacks: signed in it joins, signed out it
 * shows the preview and keeps the code through sign-in. Behind
 * `SHARED_SESSIONS`: with it off, the link says joining isn't available yet.
 *
 * With `JOINED_SESSIONS` on, the code can also be one to join sessions with. The
 * server tells which it is, and `JoinJoinedSession` takes over.
 */
function JoinSharedSessionScreen({route}: JoinSharedSessionScreenProps) {
  const isEnabled = useSessionCodesEnabled();
  const {auth} = useFirebase();
  const currentUserID = auth?.currentUser?.uid;
  const rawCode = route.params?.code;
  if (!isEnabled) {
    return (
      <JoinUnavailable
        onBack={() =>
          currentUserID ? Navigation.goBack(ROUTES.HOME) : Navigation.goBack()
        }
      />
    );
  }
  // Keyed on the code: a second link opened over this screen only changes
  // its params, and nothing from the first session may carry over.
  if (!currentUserID) {
    return <SignedOutJoin key={rawCode} rawCode={rawCode} />;
  }
  return (
    <SignedInJoin
      key={rawCode}
      rawCode={rawCode}
      currentUserID={currentUserID}
    />
  );
}

JoinSharedSessionScreen.displayName = 'JoinSharedSessionScreen';

export default JoinSharedSessionScreen;
