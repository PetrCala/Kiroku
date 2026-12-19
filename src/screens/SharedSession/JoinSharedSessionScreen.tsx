import type {StackScreenProps} from '@react-navigation/stack';
import React, {useEffect, useState} from 'react';
import {StyleSheet, View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Button from '@components/Button';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import JoinSessionHeader from '@components/SharedSession/JoinSessionHeader';
import JoinSessionPanel from '@components/SharedSession/JoinSessionPanel';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useOpenSessionWhenMember from '@hooks/useOpenSessionWhenMember';
import useSharedSessionJoin from '@hooks/useSharedSessionJoin';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import type {PublicScreensParamList} from '@libs/Navigation/types';
import {getDefaultSessionName} from '@libs/SessionName';
import {findJoinedSessionForCode} from '@libs/SharedSessionJoinUtils';
import {normalizeJoinCode} from '@libs/SharedSessionUtils';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import * as SharedSession from '@userActions/SharedSession';
import type {SharedSessionErrorKind} from '@userActions/SharedSession';
import {
  joinAndOpenSharedSession,
  openJoinedSession,
} from '@userActions/SharedSessionJoin';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {SharedSessionPreview} from '@src/types/onyx';

type JoinSharedSessionScreenProps = StackScreenProps<
  PublicScreensParamList,
  typeof SCREENS.SHARED_SESSION_JOIN
>;

const localStyles = StyleSheet.create({
  content: {
    maxWidth: 420,
  },
});

/** The session's name: what the host typed, or the generated default. */
function getPreviewName(preview: SharedSessionPreview): string {
  const typed = preview.name?.trim();
  if (typed) {
    return typed;
  }
  return getDefaultSessionName({
    start_time: preview.start_time,
    timezone: preview.timezone,
    ongoing: true,
    type: CONST.SESSION.TYPES.LIVE,
  });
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
  const {isOffline} = useNetwork();
  const userData = useCurrentUserData();
  const [sharedSessions] = useOnyx(ONYXKEYS.COLLECTION.SHARED_SESSION);
  const code = normalizeJoinCode(rawCode);

  const [preview, setPreview] = useState<SharedSessionPreview>();
  const [loadError, setLoadError] = useState<SharedSessionErrorKind>();
  const [loadAttempt, setLoadAttempt] = useState(0);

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
  });

  // Runs on open, on a retry, and again when the connection comes back,
  // until a preview has loaded.
  useEffect(() => {
    if (!code || isOffline || preview) {
      return;
    }
    let isCurrent = true;
    SharedSession.getSharedSessionPreview(code)
      .then(sessionPreview => {
        if (!isCurrent) {
          return;
        }
        setLoadError(undefined);
        setPreview(sessionPreview);
      })
      .catch((error: unknown) => {
        if (!isCurrent) {
          return;
        }
        setLoadError(SharedSession.getSharedSessionErrorKind(error));
      });
    return () => {
      isCurrent = false;
    };
  }, [code, isOffline, preview, loadAttempt]);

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

  const retryLoad = () => {
    setLoadError(undefined);
    setLoadAttempt(attempt => attempt + 1);
  };

  const goBack = () => Navigation.goBack(ROUTES.HOME);

  const renderMessage = (message: string) => (
    <Text style={[styles.textNormal, styles.textAlignCenter]}>{message}</Text>
  );

  const renderNotFound = () => (
    <View
      style={[styles.w100, styles.alignItemsCenter]}
      testID="shared-session-join-not-found">
      <Text style={[styles.headerText, styles.textAlignCenter, styles.mb3]}>
        {translate('sharedSessionJoin.notFoundTitle')}
      </Text>
      {renderMessage(translate('sharedSessionJoin.notFound'))}
      <Button
        success
        large
        text={translate('sharedSessionJoin.enterCode')}
        onPress={() => Navigation.navigate(ROUTES.SHARED_SESSION_JOIN_CODE)}
        style={[styles.w100, styles.mt5]}
        testID="shared-session-join-enter-code"
      />
    </View>
  );

  const renderLoadError = () => (
    <>
      {renderMessage(
        translate(
          loadError === 'rate_limited'
            ? 'sharedSessionJoin.error.rateLimited'
            : 'sharedSessionJoin.error.couldNotLoad',
        ),
      )}
      <Button
        large
        text={translate('sharedSessionJoin.tryAgain')}
        onPress={retryLoad}
        style={[styles.w100, styles.mt5]}
        testID="shared-session-join-retry"
      />
    </>
  );

  const renderPreview = (sessionPreview: SharedSessionPreview) => {
    if (flow.errorKind === 'not_found') {
      return renderNotFound();
    }
    if (isOpeningOwn) {
      return (
        <View
          style={styles.alignItemsCenter}
          testID="shared-session-join-opening">
          <FlexibleLoadingIndicator />
          {renderMessage(translate('sharedSessionJoin.opening'))}
        </View>
      );
    }
    const sessionName = getPreviewName(sessionPreview);
    // Without a name the panel says "the host" instead of "Unknown".
    const hostName = sessionPreview.host.profile.display_name?.trim();
    return (
      <>
        <JoinSessionHeader
          photoUrl={sessionPreview.host.profile.photo_url}
          title={
            flow.shouldConfirmFriendship
              ? translate('sharedSessionJoin.confirmTitle', {sessionName})
              : sessionName
          }
          lines={[
            translate('sharedSessionJoin.hostedBy', {
              displayName: hostName || translate('common.unknown'),
            }),
          ]}
          startTime={sessionPreview.start_time}
          memberCount={sessionPreview.member_count}
        />
        <JoinSessionPanel
          flow={flow}
          hostName={hostName || undefined}
          secondaryText={translate('common.cancel')}
          onSecondaryPress={goBack}
          secondaryTestID="shared-session-join-cancel"
        />
      </>
    );
  };

  const renderBody = () => {
    if (!code) {
      return renderNotFound();
    }
    if (preview) {
      return renderPreview(preview);
    }
    if (isOffline) {
      return renderMessage(translate('common.thisFeatureRequiresInternet'));
    }
    if (loadError === 'not_found') {
      return renderNotFound();
    }
    if (loadError) {
      return renderLoadError();
    }
    return <FlexibleLoadingIndicator />;
  };

  return (
    <ScreenWrapper testID={JoinSharedSessionScreen.displayName}>
      <HeaderWithBackButton
        title={translate('sharedSessionJoin.title')}
        onBackButtonPress={goBack}
        shouldAlignTitleStart
      />
      <ScrollView
        contentContainerStyle={[
          styles.flexGrow1,
          styles.alignItemsCenter,
          styles.p5,
        ]}>
        <View
          style={[styles.w100, styles.alignItemsCenter, localStyles.content]}>
          {renderBody()}
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
}

/**
 * Target of a shared session's join link (`s/<code>`, also what its QR code
 * encodes), registered in both root stacks. Behind `SHARED_SESSIONS`: with it
 * off the route shows the not-found view, as before.
 */
function JoinSharedSessionScreen({route}: JoinSharedSessionScreenProps) {
  const isEnabled = useSharedSessionsEnabled();
  const {auth} = useFirebase();
  const currentUserID = auth?.currentUser?.uid;
  if (!isEnabled || !currentUserID) {
    return <NotFoundScreen />;
  }
  return (
    // Keyed on the code: a second link opened over this screen only changes
    // its params, and nothing from the first session may carry over.
    <SignedInJoin
      key={route.params?.code}
      rawCode={route.params?.code}
      currentUserID={currentUserID}
    />
  );
}

JoinSharedSessionScreen.displayName = 'JoinSharedSessionScreen';

export default JoinSharedSessionScreen;
