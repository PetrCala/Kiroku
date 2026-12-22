import React from 'react';
import useLocalize from '@hooks/useLocalize';
import useUnsentChanges from '@hooks/useUnsentChanges';
import ConfirmModal from './ConfirmModal';

type SignOutConfirmModalProps = {
  /** Modal visibility */
  isVisible: boolean;

  /** The user chose to sign out */
  onConfirm: () => void;

  /** The user chose to stay signed in */
  onCancel: () => void;
};

/**
 * "Are you sure?" before signing out. When something hasn't reached the server
 * yet, it says that signing out loses it.
 */
function SignOutConfirmModal({
  isVisible,
  onConfirm,
  onCancel,
}: SignOutConfirmModalProps) {
  const {translate} = useLocalize();
  const unsentChanges = useUnsentChanges();

  let prompt = translate('settingsScreen.signOutConfirmationText');
  if (unsentChanges === 'sessions') {
    prompt = translate('settingsScreen.signOutUnsentSessionsText');
  } else if (unsentChanges === 'other') {
    prompt = translate('settingsScreen.signOutUnsentChangesText');
  }

  return (
    <ConfirmModal
      danger
      title={translate('common.areYouSure')}
      prompt={prompt}
      confirmText={translate('settingsScreen.signOut')}
      cancelText={translate('common.cancel')}
      isVisible={isVisible}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}

SignOutConfirmModal.displayName = 'SignOutConfirmModal';

export default SignOutConfirmModal;
