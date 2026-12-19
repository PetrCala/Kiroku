import {useEffect, useRef, useState} from 'react';
import {navigateToJoinedSession} from '@userActions/SharedSessionJoin';
import type {JoinResult} from '@userActions/SharedSessionJoin';

/**
 * For the Join and invite screens: when the user turns out to be in the
 * session already, open it once instead of asking them to join again.
 *
 * `shouldOpen` says the user is a member and nothing else is joining right
 * now. `open` loads the session into the live buffer. If it can't (the
 * session ended, or the device is offline), the screen goes back to offering
 * the join. Returns whether the session is being opened, for the screen to
 * show that instead of the join.
 */
function useOpenSessionWhenMember(
  shouldOpen: boolean,
  open: () => Promise<JoinResult>,
): boolean {
  const hasTriedRef = useRef(false);
  const [hasFailed, setHasFailed] = useState(false);
  const isOpening = shouldOpen && !hasFailed;

  useEffect(() => {
    if (!isOpening || hasTriedRef.current) {
      return;
    }
    hasTriedRef.current = true;
    open()
      .then(({sessionId, isOpen}) => {
        if (!isOpen) {
          setHasFailed(true);
          return;
        }
        navigateToJoinedSession(sessionId, isOpen);
      })
      .catch(() => setHasFailed(true));
  }, [isOpening, open]);

  return isOpening;
}

export default useOpenSessionWhenMember;
