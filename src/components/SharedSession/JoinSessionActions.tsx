import React from 'react';
import {StyleSheet, View} from 'react-native';
import Button from '@components/Button';
import FixedFooter from '@components/FixedFooter';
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
  conflict: 'sharedSessionJoin.error.conflict',
  // Handled by the confirmation itself; listed for completeness.
  needs_friendship: 'sharedSessionJoin.error.generic',
  rate_limited: 'sharedSessionJoin.error.rateLimited',
  offline: 'common.thisFeatureRequiresInternet',
  unknown: 'sharedSessionJoin.error.generic',
  still_saving: 'sharedSessionJoin.error.stillSaving',
};

const localStyles = StyleSheet.create({
  // The same column as the screen's body above, so on a wide screen the
  // buttons line up with the text they act on.
  column: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
});

type JoinSessionActionsProps = {
  /** The join flow (`useSharedSessionJoin`) */
  flow: UseSharedSessionJoinResult;

  /** The host's name, or `undefined` when the host isn't known */
  hostName: string | undefined;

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
 * The Join screen's two actions, at the bottom of the screen like the app's
 * other screens that end in a choice: Join on top, in the primary colour,
 * and Cancel or Decline under it. They stay put while the details above
 * them scroll.
 *
 * Whatever stops a join (no connection, a refusal from the server, a decline
 * that failed) is said in a line right above the buttons, where the user is
 * looking when it happens.
 */
function JoinSessionActions({
  flow,
  hostName,
  secondaryText,
  onSecondaryPress,
  isSecondaryLoading = false,
  secondaryTestID,
  secondaryErrorMessage,
}: JoinSessionActionsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {shouldConfirmFriendship, isJoining, errorKind, didRefuseMove, join} =
    flow;

  let joinText = translate('sharedSessionJoin.join');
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
    <FixedFooter style={styles.pt3}>
      <View style={localStyles.column}>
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
          isLoading={isJoining}
          isDisabled={isOffline}
          testID="shared-session-join-button"
        />
        <Button
          large
          text={secondaryText}
          onPress={onSecondaryPress}
          isLoading={isSecondaryLoading}
          isDisabled={isJoining}
          style={styles.mt3}
          testID={secondaryTestID}
        />
      </View>
    </FixedFooter>
  );
}

JoinSessionActions.displayName = 'JoinSessionActions';

export default JoinSessionActions;
