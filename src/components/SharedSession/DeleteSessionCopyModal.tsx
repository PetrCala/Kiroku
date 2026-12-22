import React from 'react';
import ConfirmModal from '@components/ConfirmModal';
import useLocalize from '@hooks/useLocalize';
import * as SessionDelete from '@userActions/SessionDelete';
import type {DrinkingSession, DrinkingSessionId} from '@src/types/onyx';

type DeleteSessionCopyModalProps = {
  /** The shared session */
  sessionId: DrinkingSessionId;

  /** The user's own copy of it */
  session: DrinkingSession;

  isVisible: boolean;

  onClose: () => void;

  /** Called just before the copy is deleted, to leave a page about it */
  onBeforeDelete?: () => void;
};

/**
 * Asks before the user deletes their copy of a shared session. A solo session
 * goes without a question, since there is an undo, and this one can be undone
 * just the same. But deleting it also takes the user's drinks away from
 * everyone else, which nobody would expect from their own history.
 */
function DeleteSessionCopyModal({
  sessionId,
  session,
  isVisible,
  onClose,
  onBeforeDelete,
}: DeleteSessionCopyModalProps) {
  const {translate} = useLocalize();

  return (
    <ConfirmModal
      danger
      title={translate('liveSessionScreen.deleteSessionPrompt')}
      prompt={translate('sharedSessionAdmin.deletePrompt')}
      confirmText={translate('sessionMenu.delete')}
      cancelText={translate('liveSessionScreen.keepSession')}
      isVisible={isVisible}
      onConfirm={() => {
        onClose();
        onBeforeDelete?.();
        SessionDelete.holdSessionDelete(sessionId, session);
      }}
      onCancel={onClose}
      shouldShowCancelButton
    />
  );
}

DeleteSessionCopyModal.displayName = 'DeleteSessionCopyModal';

export default DeleteSessionCopyModal;
export type {DeleteSessionCopyModalProps};
