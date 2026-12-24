import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import OfflineWithFeedback from '@components/OfflineWithFeedback';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useSteadyPress from '@hooks/useSteadyPress';
import useThemeStyles from '@hooks/useThemeStyles';
import useWaitingFriendRequests from '@hooks/useWaitingNotifications/useWaitingFriendRequests';
import getDrawnRowOrder from '@libs/getDrawnRowOrder';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';

type FriendRequestAnswerProps = {
  /** Who is asking */
  userID: UserID;
};

/**
 * Accept and Decline on the profile of somebody who wants to be friends. It's
 * the request from the list behind the bell, with that row's actions and state.
 * Nothing for anybody else. It has to be there before a request comes, to tell
 * that the buttons have only just appeared.
 */
function FriendRequestAnswer({userID}: FriendRequestAnswerProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const request = useWaitingFriendRequests().find(
    ({actorID}) => actorID === userID,
  );
  const answerIfSteady = useSteadyPress(
    getDrawnRowOrder(request ? [request] : [], isOffline),
  );
  if (!request) {
    return null;
  }
  const {text, accept, decline, pendingAction, errors, onDismissErrors} =
    request;
  // Answered already, and the server hasn't said yet. After a refusal the
  // request is there to be answered again.
  const isAnswering = !!pendingAction && isEmptyObject(errors);

  return (
    <OfflineWithFeedback
      pendingAction={pendingAction}
      errors={errors}
      onClose={onDismissErrors}
      style={[styles.ph2, styles.pt4]}
      errorRowStyles={styles.mt2}>
      <Text style={[styles.textStrong, styles.textAlignCenter]}>{text}</Text>
      <View style={[styles.flexRow, styles.gap2, styles.mt3]}>
        <View style={styles.flex1}>
          <Button
            text={translate('sharedSessionJoin.invite.decline')}
            accessibilityLabel={decline.accessibilityLabel}
            isDisabled={isAnswering}
            onPress={() => answerIfSteady(decline.onPress)}
            testID="profile-decline-friend-request"
          />
        </View>
        <View style={styles.flex1}>
          <Button
            success
            text={accept.text}
            accessibilityLabel={accept.accessibilityLabel}
            isDisabled={isAnswering}
            onPress={() => answerIfSteady(accept.onPress)}
            testID="profile-accept-friend-request"
          />
        </View>
      </View>
    </OfflineWithFeedback>
  );
}

FriendRequestAnswer.displayName = 'FriendRequestAnswer';

export default FriendRequestAnswer;
