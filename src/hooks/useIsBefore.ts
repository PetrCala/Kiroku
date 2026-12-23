import {useSyncExternalStore} from 'react';

/**
 * Whether a moment is still to come. Re-renders once, when it passes, instead
 * of ticking until then. Undefined counts as passed.
 */
function useIsBefore(timestamp: number | undefined): boolean {
  const subscribe = (onChange: () => void) => {
    if (timestamp === undefined) {
      return () => {};
    }
    const timer = setTimeout(onChange, Math.max(0, timestamp - Date.now()));
    return () => clearTimeout(timer);
  };
  return useSyncExternalStore(
    subscribe,
    () => timestamp !== undefined && Date.now() < timestamp,
  );
}

export default useIsBefore;
