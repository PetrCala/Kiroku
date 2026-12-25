import updateApp from '@libs/actions/AppUpdate/updateApp';
import CONST from '@src/CONST';
import type ImportOrReloadPage from './types';

const RELOADED_KEY = CONST.SESSION_STORAGE_KEYS.RETRY_STATISTICS_REFRESHED;

/**
 * Whether a reload would bring the page back. Without a connection it would
 * lose the open app, and the app can take a while to notice that it's offline.
 */
function canFetchPage(signal: AbortSignal): Promise<boolean> {
  return fetch(window.location.href, {
    method: 'HEAD',
    cache: 'no-store',
    signal,
  }).then(
    ({ok}) => ok && !signal.aborted,
    () => false,
  );
}

/**
 * What `lazyRetry` does for the navigators, for a screen inside a running app.
 * That one doesn't ask whether there's a connection. Its mark also goes with
 * every start of the app, when the navigators load, so a screen that still
 * can't be loaded after the reload would be reloaded for ever.
 */
const importOrReloadPage: ImportOrReloadPage = (load, {isAskedFor, signal}) =>
  load().then(
    module => {
      sessionStorage.removeItem(RELOADED_KEY);
      return module;
    },
    async (error: unknown) => {
      const mayReload =
        isAskedFor || sessionStorage.getItem(RELOADED_KEY) === null;
      if (!mayReload || !(await canFetchPage(signal))) {
        throw error;
      }
      sessionStorage.setItem(RELOADED_KEY, 'true');
      // On the web this reloads the page.
      updateApp();
      // The page is on its way out, so whoever waits is left waiting.
      return new Promise<never>(() => {});
    },
  );

export default importOrReloadPage;
