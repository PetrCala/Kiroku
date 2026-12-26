import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import type {UseJoinedJoinResult} from '@hooks/useJoinedJoin';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useThemeStyles from '@hooks/useThemeStyles';
import getJoinedErrorTextPath from '@libs/JoinedErrorText';
import {getPeopleParams} from '@libs/JoinedRoundText';

type JoinedJoinActionsProps = {
  /** The join (`useJoinedJoin`) */
  flow: UseJoinedJoinResult;

  /** The yellow button's text while there's nobody to leave */
  joinText: string;

  /** The button under it: Cancel, or Decline on an invite */
  secondaryText: string;

  onSecondaryPress: () => void;

  /** Whether the button under Join is busy (a decline on its way) */
  isSecondaryLoading?: boolean;

  /** Test ID of the button under Join; its error is `<testID>-error` */
  secondaryTestID: string;

  /** Why the button under Join failed, if it did */
  secondaryErrorMessage?: string;
};

/**
 * The two buttons of a joined session's Join screens, for the footer of
 * `JoinSessionLayout`. Whatever stands in the way is said right above them, as
 * on a shared session's (`JoinSessionActions`): whom joining would leave, that
 * there's no connection, or why the last try didn't work.
 */
function JoinedJoinActions({
  flow,
  joinText,
  secondaryText,
  onSecondaryPress,
  isSecondaryLoading = false,
  secondaryTestID,
  secondaryErrorMessage,
}: JoinedJoinActionsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const {peopleToLeave, isInSharedSession, isJoining, failure, join} = flow;
  const isLeaving = !!peopleToLeave && !isInSharedSession;

  const getErrorMessage = () => {
    if (isInSharedSession) {
      return translate('joinedSession.error.leaveShared');
    }
    // This one is a question, which the line above the button asks.
    if (!failure || failure.kind === 'leave_joined_required') {
      return undefined;
    }
    return translate(getJoinedErrorTextPath(failure.kind, 'join'));
  };
  const errorMessage = getErrorMessage();

  // Offline, the reason Join is greyed out, unless an error already says it.
  const shouldShowOffline =
    isOffline && failure?.kind !== 'offline' && !secondaryErrorMessage;

  const messageStyle = [
    styles.textLabelSupporting,
    styles.textAlignCenter,
    styles.mb3,
  ];

  return (
    <View style={styles.w100}>
      {isLeaving ? (
        <Text
          style={[styles.textNormal, styles.textAlignCenter, styles.mb3]}
          testID="joined-join-leave">
          {peopleToLeave.length > 0
            ? translate(
                'joinedSession.join.leaveCurrent',
                getPeopleParams(peopleToLeave),
              )
            : translate('joinedSession.join.leaveCurrentUnknown')}
        </Text>
      ) : null}
      {shouldShowOffline ? (
        <Text style={messageStyle} testID="joined-join-offline">
          {translate('common.thisFeatureRequiresInternet')}
        </Text>
      ) : null}
      {errorMessage ? (
        <Text
          style={[messageStyle, styles.textDanger]}
          testID="joined-join-error">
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
        text={
          isLeaving ? translate('joinedSession.join.leaveAndJoin') : joinText
        }
        onPress={join}
        isLoading={isJoining}
        isDisabled={isOffline || isInSharedSession}
        testID={
          isLeaving ? 'joined-leave-current-confirm' : 'joined-join-confirm'
        }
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

JoinedJoinActions.displayName = 'JoinedJoinActions';

export default JoinedJoinActions;
export type {JoinedJoinActionsProps};
