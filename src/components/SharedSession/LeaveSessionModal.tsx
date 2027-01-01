import React, {useState} from 'react';
import {View} from 'react-native';
import ConfirmModal from '@components/ConfirmModal';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import SelectCircle from '@components/SelectCircle';
import SessionMemberAvatar from '@components/SessionJoin/SessionMemberAvatar';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {getHostSuccessors} from '@libs/SharedSessionRights';
import {isSessionAdmin} from '@libs/SharedSessionUtils';
import {leaveSession} from '@userActions/SessionLeave';
import CONST from '@src/CONST';
import type {DrinkingSessionId, SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type LeaveSessionModalProps = {
  /** The session to leave */
  sessionId: DrinkingSessionId;

  /** The whole shared session */
  sharedSession: SharedSession;

  /** The signed-in user */
  userID: UserID | undefined;

  isVisible: boolean;

  onClose: () => void;
};

/**
 * Asks before the user leaves a shared session, and says what that does. Their
 * drinks stay in it. The host picks who takes over: whoever has been in it the
 * longest is picked already, so leaving stays one more tap. The last one there
 * is told that the session ends with them.
 */
function LeaveSessionModal({
  sessionId,
  sharedSession,
  userID,
  isVisible,
  onClose,
}: LeaveSessionModalProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [pickedID, setPickedID] = useState<UserID>();

  const others = getHostSuccessors(sharedSession, userID);
  const isHost = isSessionAdmin(sharedSession, userID);
  // Whoever was picked may have left since.
  const newHostID =
    pickedID && others.includes(pickedID) ? pickedID : others.at(0);
  const isLast = others.length === 0;

  const leave = () => {
    onClose();
    leaveSession(sessionId, isHost ? newHostID : undefined);
  };

  const prompt = (
    <View>
      <Text testID="leave-session-prompt">
        {translate(
          isLast
            ? 'sharedSessionAdmin.leaveLastPrompt'
            : 'sharedSessionAdmin.leavePrompt',
        )}
      </Text>
      {isHost && !isLast ? (
        <>
          <Text style={[styles.textStrong, styles.mt4, styles.mb1]}>
            {translate('sharedSessionAdmin.newHostLabel')}
          </Text>
          <ScrollView
            style={styles.newHostList}
            role={CONST.ROLE.RADIOGROUP}
            aria-label={translate('sharedSessionAdmin.newHostLabel')}
            testID="new-host-list">
            {others.map(memberID => {
              const profile = sharedSession.member_profiles?.[memberID];
              const name = profile?.display_name ?? translate('common.unknown');
              const isPicked = memberID === newHostID;
              return (
                <PressableWithFeedback
                  key={memberID}
                  accessibilityLabel={name}
                  role={CONST.ROLE.RADIO}
                  aria-checked={isPicked}
                  onPress={() => setPickedID(memberID)}
                  style={[
                    styles.flexRow,
                    styles.alignItemsCenter,
                    styles.gap3,
                    styles.pv2,
                  ]}
                  testID={`new-host-${memberID}`}>
                  <SessionMemberAvatar
                    photoUrl={profile?.photo_url}
                    isHost={false}
                    place="summary"
                  />
                  <Text
                    style={[styles.textNormal, styles.flex1]}
                    numberOfLines={1}>
                    {name}
                  </Text>
                  <SelectCircle isChecked={isPicked} />
                </PressableWithFeedback>
              );
            })}
          </ScrollView>
        </>
      ) : null}
    </View>
  );

  return (
    <ConfirmModal
      title={translate('sharedSessionAdmin.leaveTitle')}
      prompt={prompt}
      onConfirm={leave}
      onCancel={onClose}
      isVisible={isVisible}
      confirmText={translate('sharedSessionAdmin.leaveSession')}
      cancelText={translate('sharedSessionAdmin.stay')}
      shouldShowCancelButton
    />
  );
}

LeaveSessionModal.displayName = 'LeaveSessionModal';

export default LeaveSessionModal;
export type {LeaveSessionModalProps};
