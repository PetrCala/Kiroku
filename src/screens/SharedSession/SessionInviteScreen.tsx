import type {StackScreenProps} from '@react-navigation/stack';
import React, {useCallback, useEffect, useState} from 'react';
import {Share, View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import ConfirmModal from '@components/ConfirmModal';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import MenuItem from '@components/MenuItem';
import {PressableWithFeedback} from '@components/Pressable';
import QRCodePanel from '@components/QRCodePanel';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useLocalize from '@hooks/useLocalize';
import useNearbyFriendsEnabled from '@hooks/useNearbyFriendsEnabled';
import useNetwork from '@hooks/useNetwork';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import useOpenSharedSession from '@hooks/useOpenSharedSession';
import useSharedSessionAccess from '@hooks/useSharedSessionAccess';
import useSharedSessionToLeave from '@hooks/useSharedSessionToLeave';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import {getJoinLink} from '@libs/SessionJoinCode';
import {getSessionDisplayName} from '@libs/SessionName';
import {
  isSessionAdmin,
  isSharedSession,
  mayInviteToSession,
} from '@libs/SharedSessionUtils';
import {copyToClipboard} from '@libs/StringUtilsKiroku';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import * as SharedSession from '@userActions/SharedSession';
import {getJoinErrorKind, shareSession} from '@userActions/SharedSessionJoin';
import type {JoinErrorKind} from '@userActions/SharedSessionJoin';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {DrinkingSessionId} from '@src/types/onyx';

type SessionInviteScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.INVITE
>;

/** Largest QR edge: big enough to scan from across a table. */
const QR_MAX_SIZE = 260;

/** Screen padding, card padding and the QR panel's white margin combined. */
const QR_HORIZONTAL_INSET = 112;

/** How long the share button reads "Link copied" after copying instead. */
const COPIED_FEEDBACK_MS = 2000;

/**
 * Where a failed fetch leaves the screen, by what went wrong. A session that
 * has ended (409) or that the user may not invite to (403, 460) won't come
 * right by trying again, and neither will sharing one while the user is in
 * another shared session; anything else might.
 */
const FETCH_ERRORS: Partial<Record<JoinErrorKind, TranslationPaths>> = {
  conflict: 'sharedSessionLive.inviteScreen.error.ended',
  unable: 'sharedSessionLive.inviteScreen.error.notAllowed',
  permission: 'sharedSessionLive.inviteScreen.error.notAllowed',
  leave_current_required: 'sharedSessionOps.leaveCurrentRequired',
  leave_joined_required: 'joinedSession.error.leaveToShare',
};

/** The join code split in two halves, the way it is read out. */
function formatJoinCode(code: string): string {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)} ${code.slice(half)}`;
}

/**
 * The live session's invite screen (RFC §7.1, §7.2): a big QR code of the
 * session's join link, the code under it in large type for reading out, and
 * the ways to send it on: the system share sheet, and a friend invite.
 *
 * Opening it is what shares a session. The first fetch of the code promotes a
 * solo session to a shared one (RFC §4.1): the host's own record becomes a
 * projection of the shared document and the live screen goes on as before.
 * The code is fetched on every open, which also picks up one reset on another
 * phone; a code this device already holds shows in the meantime.
 *
 * Sharing a session takes the user out of the shared one they are in now. So
 * with one to leave, nothing is fetched until they have read that and agreed.
 *
 * Only the admin resets the code. The old link, QR code and typed code stop
 * working at once, and the server sends the new one to every member who may
 * show it, so this screen open on another phone follows.
 */
function SessionInviteScreen({route}: SessionInviteScreenProps) {
  const {sessionId} = route.params;
  const styles = useThemeStyles();
  const dayStartHour = useOwnDayStartHour();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const {windowWidth} = useWindowDimensions();
  const {isOffline} = useNetwork();
  const {auth} = useFirebase();
  const isEnabled = useSharedSessionsEnabled();
  const isNearbyFriendsEnabled = useNearbyFriendsEnabled();
  const [ongoingSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const storedSession = useCurrentUserDrinkingSessions()?.[sessionId];
  const [sharedSession] = useOnyx(
    `${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`,
  );

  const [fetchedCode, setFetchedCode] = useState<string>();
  const [fetchError, setFetchError] = useState<JoinErrorKind>();
  const [namedSessionId, setNamedSessionId] = useState<DrinkingSessionId>();
  const [agreedSessionId, setAgreedSessionId] = useState<DrinkingSessionId>();
  const [isResetConfirmVisible, setIsResetConfirmVisible] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [hasResetFailed, setHasResetFailed] = useState(false);
  const [isLinkCopied, setIsLinkCopied] = useState(false);

  const session =
    ongoingSession?.id === sessionId ? ongoingSession : storedSession;
  // Opened again on a session that is already shared (after a reload, say),
  // the code's answer patches only `join_code`. The whole session says who the
  // host is, and with it whether the code can be reset here.
  const {formerStatus} = useSharedSessionAccess(sessionId, session);
  const isShared = isSharedSession(session) || !!sharedSession?.members;
  useOpenSharedSession(sessionId, !formerStatus && isShared);
  // A session shared already makes nobody leave. One this device doesn't have
  // is the server's to judge, which names the session to leave if there is one.
  const sessionToLeave = useSharedSessionToLeave({
    exceptSessionId: sessionId,
    namedSessionId,
    isNeeded: !isShared && (!!session || !!namedSessionId),
  });
  const leaveNotice =
    sessionToLeave?.sessionId === agreedSessionId
      ? undefined
      : sessionToLeave?.notice;
  // Left on this device already, and the server has yet to hear: nothing to
  // agree to, but the leave has to get there first.
  const leftSessionId = sessionToLeave?.notice
    ? undefined
    : sessionToLeave?.sessionId;
  const leaveSessionId = agreedSessionId ?? leftSessionId;
  const hasEnded =
    sharedSession?.ongoing === false || fetchError === 'conflict';
  // The host can stop members from inviting while this is open. The code goes
  // from the shared session then, and the one fetched here has to go too.
  const isInvitingOff =
    !!sharedSession?.members &&
    !mayInviteToSession(sharedSession, auth.currentUser?.uid);
  const problem = isInvitingOff && !hasEnded ? 'permission' : fetchError;
  const problemKey = problem ? FETCH_ERRORS[problem] : undefined;
  // Nor may someone the host removed meanwhile, who has no shared session here.
  const errorMessageKey = formerStatus
    ? 'sharedSessionAdmin.notInSession'
    : problemKey;
  // The shared document holds the code once the session is shared, and is
  // what changes when the code is reset anywhere. Before the first answer
  // arrives (or if its Onyx data hasn't been applied yet) the answer's own
  // code stands in. A session that ended has none, and a code the server no
  // longer lets this user show stays hidden too.
  const code =
    hasEnded || errorMessageKey
      ? undefined
      : (sharedSession?.join_code ?? fetchedCode ?? undefined);
  const joinLink = code ? getJoinLink(code) : undefined;
  const isAdmin = isSessionAdmin(sharedSession, auth.currentUser?.uid);
  const canRetry = !!fetchError && !errorMessageKey && !isOffline;

  const requestCode = useCallback(() => {
    shareSession(sessionId, leaveSessionId)
      .then(newCode => {
        setFetchedCode(newCode);
        setFetchError(undefined);
      })
      .catch((error: unknown) => {
        const currentSessionId = SharedSession.getCurrentSharedSessionId(error);
        if (currentSessionId && currentSessionId !== leaveSessionId) {
          setNamedSessionId(currentSessionId);
          return;
        }
        setFetchError(getJoinErrorKind(error));
      });
  }, [sessionId, leaveSessionId]);

  // On open, and again whenever the connection comes back.
  const mustAgreeFirst = !!leaveNotice;
  useEffect(() => {
    if (!isEnabled || isOffline || mustAgreeFirst) {
      return;
    }
    requestCode();
  }, [isEnabled, isOffline, mustAgreeFirst, requestCode]);

  const retry = () => {
    setFetchError(undefined);
    requestCode();
  };

  useEffect(() => {
    if (!isLinkCopied) {
      return;
    }
    const timer = setTimeout(() => setIsLinkCopied(false), COPIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [isLinkCopied]);

  // The message carries the link itself, so every target gets it once. Where
  // there is no share sheet (many desktop browsers), the link is copied. A
  // browser's share sheet the user closed rejects with `AbortError`: they
  // chose not to share, so nothing is copied.
  const shareLink = () => {
    if (!joinLink) {
      return;
    }
    Share.share({
      message: translate('sharedSessionLive.inviteScreen.shareMessage', {
        link: joinLink,
      }),
    }).catch((error: unknown) => {
      if ((error as {name?: unknown} | null)?.name === 'AbortError') {
        return;
      }
      copyToClipboard(joinLink);
      setIsLinkCopied(true);
    });
  };

  const resetCode = () => {
    setIsResetConfirmVisible(false);
    setIsResetting(true);
    setHasResetFailed(false);
    SharedSession.resetSessionJoinCode(sessionId)
      .then(setFetchedCode)
      .catch(() => setHasResetFailed(true))
      .finally(() => setIsResetting(false));
  };

  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  const qrSize = Math.min(QR_MAX_SIZE, windowWidth - QR_HORIZONTAL_INSET);

  const renderPlaceholder = () => {
    const sizeStyle = StyleUtils.getWidthAndHeightStyle(qrSize);
    if (errorMessageKey) {
      return (
        <View
          style={[
            styles.mt4,
            styles.justifyContentCenter,
            styles.alignItemsCenter,
            styles.ph3,
            sizeStyle,
          ]}>
          <Text
            style={[styles.textNormal, styles.textAlignCenter]}
            testID="session-invite-error">
            {translate(errorMessageKey)}
          </Text>
        </View>
      );
    }
    if (isOffline || fetchError === 'offline') {
      return (
        <View
          style={[
            styles.mt4,
            styles.justifyContentCenter,
            styles.alignItemsCenter,
            styles.ph3,
            sizeStyle,
          ]}>
          <Text
            style={[styles.textNormal, styles.textAlignCenter]}
            testID="session-invite-offline">
            {translate('sharedSessionLive.inviteScreen.offline')}
          </Text>
        </View>
      );
    }
    if (leaveNotice) {
      return (
        <View
          style={[
            styles.mt4,
            styles.justifyContentCenter,
            styles.alignItemsCenter,
            styles.ph3,
            sizeStyle,
          ]}>
          <Text
            style={[styles.textNormal, styles.textAlignCenter]}
            testID="session-invite-leave">
            {leaveNotice}
          </Text>
          <Button
            large
            success
            text={translate('sharedSessionAdmin.leaveAndShare')}
            onPress={() => setAgreedSessionId(sessionToLeave?.sessionId)}
            style={[styles.w100, styles.mt5]}
            testID="session-invite-leave-and-share"
          />
        </View>
      );
    }
    if (fetchError) {
      return (
        <View
          style={[
            styles.mt4,
            styles.justifyContentCenter,
            styles.alignItemsCenter,
            styles.ph3,
            sizeStyle,
          ]}>
          <Text
            style={[styles.textNormal, styles.textAlignCenter]}
            testID="session-invite-error">
            {translate(
              fetchError === 'still_saving'
                ? 'sharedSessionJoin.error.stillSaving'
                : 'sharedSessionLive.inviteScreen.error.couldNotLoad',
            )}
          </Text>
          {canRetry ? (
            <Button
              large
              text={translate('sharedSessionLive.inviteScreen.tryAgain')}
              onPress={retry}
              style={[styles.w100, styles.mt5]}
              testID="session-invite-retry"
            />
          ) : null}
        </View>
      );
    }
    return (
      <View
        style={[
          styles.mt4,
          styles.justifyContentCenter,
          styles.alignItemsCenter,
          styles.ph3,
          sizeStyle,
        ]}
        testID="session-invite-loading">
        <FlexibleLoadingIndicator />
      </View>
    );
  };

  return (
    <ScreenWrapper
      testID={SessionInviteScreen.displayName}
      shouldShowOfflineIndicator={false}>
      <HeaderWithBackButton
        title={translate('sharedSessionLive.inviteScreen.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
      <ScrollView
        contentContainerStyle={[
          styles.flexGrow1,
          styles.alignItemsCenter,
          styles.p5,
        ]}>
        <View
          style={[styles.w100, styles.alignItemsCenter, styles.narrowColumn]}>
          <View style={styles.qrCodeCard}>
            {!!session && (
              <Text
                style={[styles.textHeadlineH2, styles.textAlignCenter]}
                numberOfLines={1}
                testID="session-invite-name">
                {getSessionDisplayName(session, dayStartHour)}
              </Text>
            )}
            <Text
              style={[
                styles.textLabelSupporting,
                styles.textAlignCenter,
                styles.mt1,
              ]}>
              {translate('sharedSessionLive.inviteScreen.scanToJoin')}
            </Text>
            {joinLink ? (
              <QRCodePanel
                value={joinLink}
                size={qrSize}
                accessibilityLabel={translate(
                  'sharedSessionLive.inviteScreen.qrCodeLabel',
                )}
                style={styles.mt4}
                testID="session-invite-qr"
              />
            ) : (
              renderPlaceholder()
            )}
            {!!code && (
              <>
                <Text
                  style={[
                    styles.mutedTextLabel,
                    styles.textAlignCenter,
                    styles.mt4,
                  ]}>
                  {translate('sharedSessionLive.inviteScreen.codeLabel')}
                </Text>
                <Text
                  style={[styles.sessionJoinCode, styles.mt1]}
                  accessibilityLabel={code.split('').join(' ')}
                  selectable
                  testID="session-invite-code">
                  {formatJoinCode(code)}
                </Text>
              </>
            )}
          </View>
          <Text style={[styles.textNormal, styles.textAlignCenter, styles.mt5]}>
            {translate('sharedSessionLive.inviteScreen.explain')}
          </Text>
          {isAdmin && !!code ? (
            <PressableWithFeedback
              accessibilityLabel={translate(
                'sharedSessionLive.inviteScreen.resetCode',
              )}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={() => setIsResetConfirmVisible(true)}
              disabled={isOffline || isResetting}
              style={[
                styles.sessionInviteResetRow,
                styles.mt3,
                (isOffline || isResetting) && styles.buttonOpacityDisabled,
              ]}
              testID="session-invite-reset">
              <Text style={[styles.textLabelSupporting, styles.textStrong]}>
                {translate('sharedSessionLive.inviteScreen.resetCode')}
              </Text>
            </PressableWithFeedback>
          ) : null}
          {hasResetFailed ? (
            <Text
              style={[styles.textDanger, styles.textAlignCenter, styles.mt2]}
              testID="session-invite-reset-error">
              {translate('sharedSessionLive.inviteScreen.error.couldNotReset')}
            </Text>
          ) : null}
          {isNearbyFriendsEnabled && !hasEnded ? (
            <View
              style={[styles.sessionInviteNearbyRow, styles.mt5]}
              testID="session-invite-nearby">
              <MenuItem
                icon={KirokuIcons.Location}
                title={translate('nearbyFriends.title')}
                description={translate(
                  'privacyScreen.nearbyFriends.description',
                )}
                shouldShowRightIcon
                onPress={() =>
                  Navigation.navigate(ROUTES.SETTINGS_PRIVACY_NEARBY_FRIENDS)
                }
              />
            </View>
          ) : null}
        </View>
      </ScrollView>
      {/* Two buttons share the bar, each half of it, as on the live screen. */}
      <BottomActionBar containerStyle={styles.gap2}>
        <View style={styles.flex1}>
          <Button
            large
            success
            style={styles.buttonLargeSuccess}
            text={translate(
              isLinkCopied
                ? 'sharedSessionLive.inviteScreen.linkCopied'
                : 'sharedSessionLive.inviteScreen.shareLink',
            )}
            onPress={shareLink}
            isDisabled={!joinLink || isResetting}
            testID="session-invite-share"
          />
        </View>
        <View style={styles.flex1}>
          <Button
            large
            style={styles.buttonLarge}
            text={translate('sharedSessionLive.inviteScreen.inviteFriends')}
            onPress={() =>
              Navigation.navigate(
                ROUTES.DRINKING_SESSION_INVITE_FRIENDS.getRoute(sessionId),
              )
            }
            isDisabled={
              hasEnded ||
              isInvitingOff ||
              !!formerStatus ||
              fetchError === 'unable'
            }
            testID="session-invite-friends"
          />
        </View>
      </BottomActionBar>
      <ConfirmModal
        danger
        title={translate('sharedSessionLive.inviteScreen.resetTitle')}
        prompt={translate('sharedSessionLive.inviteScreen.resetPrompt')}
        confirmText={translate('sharedSessionLive.inviteScreen.resetConfirm')}
        cancelText={translate('common.cancel')}
        isVisible={isResetConfirmVisible}
        onConfirm={resetCode}
        onCancel={() => setIsResetConfirmVisible(false)}
        shouldShowCancelButton
      />
    </ScreenWrapper>
  );
}

SessionInviteScreen.displayName = 'SessionInviteScreen';

export default SessionInviteScreen;
