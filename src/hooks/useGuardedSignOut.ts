import {useState} from 'react';
import useUnsentChanges from './useUnsentChanges';

/**
 * For a sign-out button that has no confirm prompt of its own: it signs out at
 * once, and asks first only when something would be lost.
 *
 * Wire the other three values to a `SignOutConfirmModal`. Inside another modal,
 * render it within that modal's content.
 */
function useGuardedSignOut(signOut: () => void) {
  const unsentChanges = useUnsentChanges();
  const [isConfirmVisible, setIsConfirmVisible] = useState(false);

  const onSignOutPress = () => {
    if (unsentChanges) {
      setIsConfirmVisible(true);
      return;
    }
    signOut();
  };

  const onConfirm = () => {
    setIsConfirmVisible(false);
    signOut();
  };

  const onCancel = () => setIsConfirmVisible(false);

  return {onSignOutPress, isConfirmVisible, onConfirm, onCancel};
}

export default useGuardedSignOut;
