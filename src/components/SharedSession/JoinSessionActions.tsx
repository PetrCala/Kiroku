import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import type {UseSharedSessionJoinResult} from '@hooks/useSharedSessionJoin';
import useThemeStyles from '@hooks/useThemeStyles';
import type {JoinErrorKind} from '@userActions/SharedSessionJoin';
import type {TranslationPaths} from '@src/languages/types';

const ERROR_MESSAGES: Record<JoinErrorKind, TranslationPaths> = {
  not_found: 'sharedSessionJoin.notFound',
  unable: 'sharedSessionJoin.error.unable',
  permission: 'sharedSessionJoin.error.unable',
  unprocessable: 'sharedSessionJoin.error.conflict',
  conflict: 'sharedSessionJoin.error.conflict',
  leave_current_required: 'sharedSessionOps.leaveCurrentRequired',
  leave_joined_required: 'joinedSession.error.leaveToShare',
  // Handled by the confirmation itself; listed for completeness.
  needs_friendship: 'sharedSessionJoin.error.generic',
  rate_limited: 'sharedSessionJoin.error.rateLimited',
  offline: 'common.thisFeatureRequiresInternet',
  unknown: 'sharedSessionJoin.error.generic',
  still_saving: 'sharedSessionJoin.error.stillSaving',
};

type JoinSessionActionsProps = {
  /** The join flow (`useSharedSessionJoin`) */
  flow: UseSharedSessionJoinResult;

  /** The host's name, or `undefined` when the host isn't known */
  hostName: string | undefined;

  /**
   * Whether the host's name is still loading. A friendship can't be agreed to
   * before it's there, so Join waits.
   */
  isHostNamePending?: boolean;

  /** The button under Join: Cancel, or Decline on an invite */
  secondaryText: string;

  /** What the button under Join does */
  onSecondaryPress: () => void;

  /** Whether the button under Join is busy (a decline on its way) */
  isSecondaryLoading?: boolean;

  /** Test ID of the button under Join; its error is `<testID>-error` */
  secondaryTestID: string;

  /** Why the button under Join failed, if it did (a decline that didn't go through) */
  secondaryErrorMessage?: string;
};

/**
 * The Join screen's two actions, for the footer of `JoinSessionLayout`. They
 * stack like the app's other pairs (`ConfirmContent`, `VerifyEmailModal`):
 * Join on top, in the primary colour, and Cancel or Decline close under it.
 *
 * Whatever stops a join (no connection, a refusal from the server, a decline
 * that failed) is said in a line right above the buttons, where the user is
 * looking when it happens. So is the session they leave by joining: a line in
 * the body could be below the edge on a small phone, and unread.
 */
function JoinSessionActions({
  flow,
  hostName,
  isHostNamePending = false,
  secondaryText,
  onSecondaryPress,
  isSecondaryLoading = false,
  secondaryTestID,
  secondaryErrorMessage,
}: JoinSessionActionsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {
    leaveNotice,
    shouldConfirmFriendship,
    isJoining,
    errorKind,
    didRefuseMove,
    join,
  } = flow;

  let joinText = translate(
    leaveNotice ? 'sharedSessionAdmin.leaveAndJoin' : 'sharedSessionJoin.join',
  );
  if (shouldConfirmFriendship) {
    joinText = hostName
      ? translate('sharedSessionJoin.joinAndAdd', {displayName: hostName})
      : translate('sharedSessionJoin.joinAndAddHost');
  }

  let errorMessage: string | undefined;
  if (didRefuseMove) {
    errorMessage = translate('sharedSessionJoin.error.moveRefused');
  } else if (errorKind) {
    errorMessage = translate(ERROR_MESSAGES[errorKind]);
  }

  // Offline, the reason Join is greyed out, unless an error already says it.
  const offlineMessage = translate('common.thisFeatureRequiresInternet');
  const shouldShowOffline =
    isOffline &&
    errorMessage !== offlineMessage &&
    secondaryErrorMessage !== offlineMessage;

  const messageStyle = [
    styles.textLabelSupporting,
    styles.textAlignCenter,
    styles.mb3,
  ];

  return (
    <View style={styles.w100}>
      {leaveNotice ? (
        <Text
          style={[styles.textNormal, styles.textAlignCenter, styles.mb3]}
          testID="shared-session-join-leave">
          {leaveNotice}
        </Text>
      ) : null}
      {shouldShowOffline ? (
        <Text style={messageStyle} testID="shared-session-join-offline">
          {offlineMessage}
        </Text>
      ) : null}
      {errorMessage ? (
        <Text
          style={[messageStyle, styles.textDanger]}
          testID="shared-session-join-error">
          {errorMessage}
        </Text>
      ) : null}
      {secondaryErrorMessage ? (
        <Text
          style={[messageStyle, styles.textDanger]}
          testID={`${secondaryTestID}-error`}>
          {secondaryErrorMessage}
        </Text>
      ) : null}
      <Button
        success
        large
        text={joinText}
        onPress={join}
        isLoading={isJoining || (shouldConfirmFriendship && isHostNamePending)}
        isDisabled={isOffline}
        testID="shared-session-join-button"
      />
      <Button
        large
        text={secondaryText}
        onPress={onSecondaryPress}
        isLoading={isSecondaryLoading}
        isDisabled={isJoining}
        style={styles.mt1}
        testID={secondaryTestID}
      />
    </View>
  );
}

JoinSessionActions.displayName = 'JoinSessionActions';

export default JoinSessionActions;
