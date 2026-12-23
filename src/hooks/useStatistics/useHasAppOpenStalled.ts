import {useEffect, useState} from 'react';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as PersistedRequests from '@userActions/PersistedRequests';

/**
 * Whether the app has given up on app open for now, because the server couldn't
 * be reached or was broken through all the tries. Nothing in Onyx says so: the
 * request is kept for the next time something is sent, and until then app open
 * still counts as loading.
 *
 * @param isLoading Whether app open is under way as far as Onyx knows
 */
function useHasAppOpenStalled(isLoading: boolean): boolean {
  const [hasStalled, setHasStalled] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      return;
    }
    let isCurrent = true;
    SequentialQueue.waitForIdle().then(() => {
      // The queue also comes to rest when all is sent. Then the answer is on its
      // way into Onyx.
      const isStillToSend = PersistedRequests.getAll().some(
        ({command}) => command === WRITE_COMMANDS.OPEN_APP,
      );
      if (isCurrent && isStillToSend) {
        setHasStalled(true);
      }
    });
    return () => {
      isCurrent = false;
      setHasStalled(false);
    };
  }, [isLoading]);

  return isLoading && hasStalled;
}

export default useHasAppOpenStalled;
