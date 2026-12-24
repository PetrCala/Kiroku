import navigationRef from '@navigation/navigationRef';
import type RunAfterHistoryUpdate from './types';

/**
 * React Navigation writes one history entry for all the navigations made
 * together, so what the first of them replaced would stay behind the browser's
 * Back button. It writes in a microtask after the state event, which is over
 * once a timeout runs.
 */
const runAfterHistoryUpdate: RunAfterHistoryUpdate = callback => {
  const stopListening = navigationRef.addListener('state', () => {
    stopListening();
    setTimeout(callback, 0);
  });
};

export default runAfterHistoryUpdate;
