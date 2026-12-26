import React, {useRef, useState} from 'react';
import ConfirmModal from '@components/ConfirmModal';
import useIsStillInFront from '@hooks/useIsStillInFront';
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

  /**
   * Called once they're out, to leave a page about it. Not when they've gone
   * somewhere else in the meantime.
   */
  onLeft?: () => void;
};

/**
 * Asks before the user's session is taken out of the ones it's joined with, and
 * says that nothing in it goes with that. It stays up, busy, until the server has
 * answered. Without an answer they are still in, and an alert says so.
 */
function LeaveJoinedSessionModal({
  sessionId,
  isVisible,
  onClose,
  onLeft,
}: LeaveJoinedSessionModalProps) {
  const {translate} = useLocalize();

  const isStillInFront = useIsStillInFront();
  const [isLeaving, setIsLeaving] = useState(false);
  // Set at once, so a second tap before the next render sends nothing.
  const isLeavingRef = useRef(false);

  const leave = async () => {
    if (isLeavingRef.current) {
      return;
    }
    isLeavingRef.current = true;
    setIsLeaving(true);
    const {kind} = await leaveJoinedSession(sessionId);
    isLeavingRef.current = false;
    setIsLeaving(false);
    onClose();
    if (kind === 'ok') {
      if (isStillInFront()) {
        onLeft?.();
      }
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
      isConfirmLoading={isLeaving}
      confirmText={translate('joinedSessionPage.leave')}
      cancelText={translate('joinedSessionPage.stay')}
      shouldShowCancelButton
    />
  );
}

LeaveJoinedSessionModal.displayName = 'LeaveJoinedSessionModal';

export default LeaveJoinedSessionModal;
export type {LeaveJoinedSessionModalProps};
