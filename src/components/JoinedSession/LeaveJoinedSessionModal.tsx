import React from 'react';
import ConfirmModal from '@components/ConfirmModal';
import useLocalize from '@hooks/useLocalize';
import * as ErrorUtils from '@libs/ErrorUtils';
import {leaveJoinedSession} from '@userActions/JoinedSession';
import ERRORS from '@src/ERRORS';
import type {DrinkingSessionId} from '@src/types/onyx';

type LeaveJoinedSessionModalProps = {
  /** The user's own session, which leaving takes out of its link */
  sessionId: DrinkingSessionId;

  isVisible: boolean;

  onClose: () => void;

  /** Called once they're out, to leave a page about it */
  onLeft?: () => void;
};

/**
 * Asks before the user's session is taken out of the ones it's joined with, and
 * says that nothing in it goes with that. Without an answer from the server they
 * are still in, and an alert says so.
 */
function LeaveJoinedSessionModal({
  sessionId,
  isVisible,
  onClose,
  onLeft,
}: LeaveJoinedSessionModalProps) {
  const {translate} = useLocalize();

  const leave = async () => {
    onClose();
    const {kind} = await leaveJoinedSession(sessionId);
    if (kind === 'ok') {
      onLeft?.();
      return;
    }
    ErrorUtils.raiseAppError(
      ERRORS.SESSION.LEAVE_JOINED_FAILED,
      new Error(kind),
    );
  };

  return (
    <ConfirmModal
      title={translate('joinedSessionPage.leaveTitle')}
      prompt={translate('joinedSessionPage.leavePrompt')}
      onConfirm={() => {
        leave();
      }}
      onCancel={onClose}
      isVisible={isVisible}
      confirmText={translate('joinedSessionPage.leave')}
      cancelText={translate('joinedSessionPage.stay')}
      shouldShowCancelButton
    />
  );
}

LeaveJoinedSessionModal.displayName = 'LeaveJoinedSessionModal';

export default LeaveJoinedSessionModal;
export type {LeaveJoinedSessionModalProps};
