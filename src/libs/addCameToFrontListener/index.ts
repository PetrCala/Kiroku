import type AddCameToFrontListener from './types';

/**
 * How soon after the last time coming to the front counts again. Focus moves in
 * and out of a window all the time (another window, the address bar, the
 * developer tools), and each time that counts costs a request.
 */
const MIN_INTERVAL_MS = 30 * 1000;

// Loading the page is the first time.
let lastCameToFrontAt = Date.now();

/**
 * On web, the tab or window getting focus. Becoming visible counts too: a phone's
 * browser doesn't reliably focus the page when the user switches back to it.
 */
const addCameToFrontListener: AddCameToFrontListener = callback => {
  const report = () => {
    const now = Date.now();
    if (Math.abs(now - lastCameToFrontAt) < MIN_INTERVAL_MS) {
      return;
    }
    lastCameToFrontAt = now;
    callback();
  };
  const reportIfVisible = () => {
    if (document.visibilityState !== 'visible') {
      return;
    }
    report();
  };
  window.addEventListener('focus', report);
  document.addEventListener('visibilitychange', reportIfVisible);

  return () => {
    window.removeEventListener('focus', report);
    document.removeEventListener('visibilitychange', reportIfVisible);
  };
};

export default addCameToFrontListener;
