import {useRef} from 'react';
import useSharedStartSession from '@hooks/useStartSession';
import CONST from '@src/CONST';

/**
 * Starts a live session and opens it, the way the button on Home does
 * (`@hooks/useStartSession`). The menu there closes with the first press. This
 * button stays, so it takes no other press until the first one is done.
 */
function useStartSession(): () => Promise<void> {
  const {startLiveDrinkingSession} = useSharedStartSession();
  const isStartingRef = useRef(false);

  return async () => {
    if (isStartingRef.current) {
      return;
    }
    isStartingRef.current = true;
    // Never rejects: the user has been told when it didn't open.
    await startLiveDrinkingSession(CONST.SESSION.OPENED_FROM.STATISTICS);
    isStartingRef.current = false;
  };
}

export default useStartSession;
