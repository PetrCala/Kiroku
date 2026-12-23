import {useIsFocused} from '@react-navigation/native';
import {useCallback, useEffect, useRef} from 'react';
import useAppFocusEvent from './useAppFocusEvent';
import useNetwork from './useNetwork';

type UseReadOnVisitParams = {
  /**
   * Read it. Called again only when a visit, the connection or `readKey` says
   * so, never because the function itself is a new one.
   */
  read: () => void;

  /** What's read. A new one is worth a read of its own */
  readKey: string;

  /** Whether there's anything to read */
  isEnabled: boolean;

  /** How long a read is good for (ms). By default every visit reads again */
  minInterval?: number;
};

/**
 * Read something whenever the user comes to the screen it's on: on focus, when
 * the app comes back to the front, and when the connection does. Not while
 * offline.
 */
function useReadOnVisit({
  read,
  readKey,
  isEnabled,
  minInterval = 0,
}: UseReadOnVisitParams): void {
  const isFocused = useIsFocused();
  const {isOffline} = useNetwork();
  const canRead = isEnabled && isFocused && !isOffline;

  const readRef = useRef(read);
  useEffect(() => {
    readRef.current = read;
  }, [read]);
  const lastReadRef = useRef<{key: string; at: number} | null>(null);

  const visit = useCallback(() => {
    if (!canRead) {
      return;
    }
    const last = lastReadRef.current;
    if (last?.key === readKey && Date.now() - last.at < minInterval) {
      return;
    }
    lastReadRef.current = {key: readKey, at: Date.now()};
    readRef.current();
  }, [canRead, readKey, minInterval]);

  useEffect(visit, [visit]);
  useAppFocusEvent(visit);
}

export default useReadOnVisit;
