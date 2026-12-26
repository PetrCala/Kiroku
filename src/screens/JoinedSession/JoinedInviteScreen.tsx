import type {StackScreenProps} from '@react-navigation/stack';
import React, {useEffect, useState} from 'react';
import {Share, View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import BottomActionBar from '@components/BottomActionBar';
import Button from '@components/Button';
import ConfirmModal from '@components/ConfirmModal';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import JoinedInvitedPeople from '@components/JoinedSession/JoinedInvitedPeople';
import {PressableWithFeedback} from '@components/Pressable';
import QRCodePanel from '@components/QRCodePanel';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useJoinedSession from '@hooks/useJoinedSession';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useOpenJoinedSession from '@hooks/useOpenJoinedSession';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import getJoinedErrorTextPath from '@libs/JoinedErrorText';
import type {JoinedFailureKind} from '@libs/JoinedErrorText';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import {getJoinLink} from '@libs/SharedSessionUtils';
import {copyToClipboard} from '@libs/StringUtilsKiroku';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import {
  getJoinedSessionCode,
  resetJoinedSessionCode,
} from '@userActions/JoinedSession';
import type {
  JoinedSessionCode,
  JoinedSessionResult,
} from '@userActions/JoinedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';

type JoinedInviteScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.JOINED_INVITE
>;

/** Largest QR edge: big enough to scan from across a table. */
const QR_MAX_SIZE = 260;

/** Screen padding, card padding and the QR panel's white margin combined. */
const QR_HORIZONTAL_INSET = 112;

/** How long the share button reads "Link copied" after copying instead. */
const COPIED_FEEDBACK_MS = 2000;

/** What another try can't change: the session has to be a different one. */
const FINAL_FAILURES: JoinedFailureKind[] = [
  'session_ended',
  'own_session_shared',
  'unable',
];

/** The join code split in two halves, the way it is read out. */
function formatJoinCode(code: string): string {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)} ${code.slice(half)}`;
}

/**
 * Asking people to join sessions, during the evening (docs/joined-sessions.md,
 * 4.1): a big QR code of the join link, the code under it to read out, the link
 * to send on, friends to pick, and who was asked already.
 *
 * It looks like a shared session's invite screen. Opening it makes the link,
 * with the user alone in it, and changes nothing about their session, so there's
 * nothing to agree to first. Anybody in the link can make a new code.
 */
function JoinedInviteScreen({route}: JoinedInviteScreenProps) {
  const {sessionId} = route.params;
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const {translate} = useLocalize();
  const {windowWidth} = useWindowDimensions();
  const {isOffline} = useNetwork();
  const isEnabled = useJoinedSessionsEnabled();
  const [ongoingSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const storedSession = useCurrentUserDrinkingSessions()?.[sessionId];

  const [fetched, setFetched] = useState<JoinedSessionCode>();
  const [failure, setFailure] = useState<JoinedFailureKind>();
  const [attempt, setAttempt] = useState(0);
  const [isResetConfirmVisible, setIsResetConfirmVisible] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [hasResetFailed, setHasResetFailed] = useState(false);
  const [isLinkCopied, setIsLinkCopied] = useState(false);

  const joinedID =
    storedSession?.joined_id ??
    (ongoingSession?.id === sessionId ? ongoingSession.joined_id : undefined) ??
    fetched?.joinedID;
  const joined = useJoinedSession(joinedID);
  useOpenJoinedSession(joinedID);

  // On open, again whenever the connection comes back, and on a retry. The
  // answer also makes the link the first time.
  useEffect(() => {
    if (!isEnabled || isOffline) {
      return;
    }
    let isCurrent = true;
    getJoinedSessionCode(sessionId).then(
      (result: JoinedSessionResult<JoinedSessionCode>) => {
        if (!isCurrent) {
          return;
        }
        if (result.kind === 'ok') {
          setFetched(result);
          setFailure(undefined);
          return;
        }
        setFailure(result.kind);
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [isEnabled, isOffline, sessionId, attempt]);

  useEffect(() => {
    if (!isLinkCopied) {
      return;
    }
    const timer = setTimeout(() => setIsLinkCopied(false), COPIED_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [isLinkCopied]);

  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  const hasEnded =
    failure === 'session_ended' ||
    (storedSession?.ongoing === false && ongoingSession?.id !== sessionId);
  const isFinal = hasEnded || (!!failure && FINAL_FAILURES.includes(failure));
  // The link holds the code once it's here, and is what changes when anybody
  // resets it. Until then the answer's own stands in.
  const code = isFinal
    ? undefined
    : (joined?.join_code ?? fetched?.code ?? undefined);
  const joinLink = code ? getJoinLink(code) : undefined;

  // The message carries the link itself, so every target gets it once. Without a
  // share sheet (many desktop browsers) the link is copied. A browser's sheet
  // that the user closed rejects with `AbortError`: they chose not to.
  const shareLink = () => {
    if (!joinLink) {
      return;
    }
    Share.share({
      message: translate('joinedSession.invite.shareMessage', {link: joinLink}),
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
    resetJoinedSessionCode(sessionId).then(result => {
      setIsResetting(false);
      if (result.kind === 'ok') {
        setFetched(result);
        return;
      }
      setHasResetFailed(true);
    });
  };

  const qrSize = Math.min(QR_MAX_SIZE, windowWidth - QR_HORIZONTAL_INSET);

  /** What stands in the QR code's place while there's no code to show. */
  const renderPlaceholder = () => {
    const placeStyle = [
      styles.mt4,
      styles.justifyContentCenter,
      styles.alignItemsCenter,
      styles.ph3,
      StyleUtils.getWidthAndHeightStyle(qrSize),
    ];
    const isWaitingForConnection =
      !isFinal && (isOffline || failure === 'offline');
    if (isWaitingForConnection) {
      return (
        <View style={placeStyle}>
          <Text
            style={[styles.textNormal, styles.textAlignCenter]}
            testID="session-invite-offline">
            {translate('sharedSessionLive.inviteScreen.offline')}
          </Text>
        </View>
      );
    }
    if (hasEnded || failure) {
      return (
        <View style={placeStyle}>
          <Text
            style={[styles.textNormal, styles.textAlignCenter]}
            testID="session-invite-error">
            {translate(
              hasEnded || !failure
                ? 'joinedSession.invite.ended'
                : getJoinedErrorTextPath(failure, 'invite'),
            )}
          </Text>
          {isFinal ? null : (
            <Button
              large
              text={translate('sharedSessionLive.inviteScreen.tryAgain')}
              onPress={() => {
                setFailure(undefined);
                setAttempt(current => current + 1);
              }}
              style={[styles.w100, styles.mt5]}
              testID="session-invite-retry"
            />
          )}
        </View>
      );
    }
    return (
      <View style={placeStyle} testID="session-invite-loading">
        <FlexibleLoadingIndicator />
      </View>
    );
  };

  return (
    <ScreenWrapper
      testID={JoinedInviteScreen.displayName}
      shouldShowOfflineIndicator={false}>
      <HeaderWithBackButton
        title={translate('joinedSession.people.invite')}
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
          <Text
            style={[styles.textNormal, styles.textAlignCenter, styles.mb5]}
            testID="joined-invite-explain">
            {translate('joinedSession.invite.explain')}
          </Text>
          <View style={styles.qrCodeCard}>
            <Text style={[styles.textLabelSupporting, styles.textAlignCenter]}>
              {translate('sharedSessionLive.inviteScreen.scanToJoin')}
            </Text>
            {joinLink ? (
              <QRCodePanel
                value={joinLink}
                size={qrSize}
                accessibilityLabel={translate(
                  'joinedSession.invite.qrCodeLabel',
                )}
                style={styles.mt4}
                testID="session-invite-qr"
              />
            ) : (
              renderPlaceholder()
            )}
            {code ? (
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
            ) : null}
          </View>
          {hasEnded ? null : (
            <Text
              style={[
                styles.textLabelSupporting,
                styles.textAlignCenter,
                styles.mt5,
              ]}>
              {translate('sharedSessionLive.inviteScreen.explain')}
            </Text>
          )}
          {code ? (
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
        </View>
        {joined ? (
          <View style={[styles.w100, styles.mt5]}>
            <JoinedInvitedPeople joined={joined} />
          </View>
        ) : null}
      </ScrollView>
      {/* Two buttons share the bar, each half of it, as on the live screen. */}
      <BottomActionBar containerStyle={styles.gap2}>
        <View style={styles.flex1}>
          <Button
            large
            success
            innerStyles={styles.ph2}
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
            innerStyles={styles.ph2}
            text={translate('sharedSessionLive.inviteScreen.inviteFriends')}
            onPress={() =>
              Navigation.navigate(
                ROUTES.DRINKING_SESSION_JOINED_INVITE_FRIENDS.getRoute(
                  sessionId,
                ),
              )
            }
            isDisabled={
              failure === 'unable' || failure === 'own_session_shared'
            }
            testID="session-invite-friends"
          />
        </View>
      </BottomActionBar>
      <ConfirmModal
        danger
        title={translate('sharedSessionLive.inviteScreen.resetTitle')}
        prompt={translate('joinedSession.invite.resetPrompt')}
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

JoinedInviteScreen.displayName = 'JoinedInviteScreen';

export default JoinedInviteScreen;
