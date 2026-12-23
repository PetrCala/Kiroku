import {KIROKU_DIRECT_PATHS} from '@libs/API/kirokuRoutes';
import * as ApiUtils from '@libs/ApiUtils';
import {getEnvironment} from '@libs/Environment/Environment';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {WaitingProductEvent} from '@src/types/onyx/WaitingProductEvents';
import pkg from '../../../package.json';

/** The longest a batch may take, the token included. */
const SEND_TIMEOUT_MS = 15 * 1000;

const DEVICE_PLATFORMS = {
  [CONST.PLATFORM.IOS]: 'ios',
  [CONST.PLATFORM.ANDROID]: 'android',
  [CONST.PLATFORM.WEB]: 'web',
} as const;

const INSTALLS = {
  [CONST.ENVIRONMENT.PROD]: 'store',
  [CONST.ENVIRONMENT.STAGING]: 'internal',
  [CONST.ENVIRONMENT.ADHOC]: 'adhoc',
  [CONST.ENVIRONMENT.DEV]: 'dev',
  [CONST.ENVIRONMENT.TEST]: 'dev',
} as const;

/** Refusals that say nothing about the batch itself, so it's worth keeping. */
function isWorthAnotherTry(status: number): boolean {
  return (
    status === CONST.HTTP_STATUS.UNAUTHORIZED ||
    status === CONST.HTTP_STATUS.REQUEST_TIMEOUT ||
    status === CONST.HTTP_STATUS.TOO_MANY_REQUESTS ||
    status >= CONST.HTTP_STATUS.INTERNAL_SERVER_ERROR
  );
}

async function postEvents(
  events: WaitingProductEvent[],
  accountID: UserID,
  signal: AbortSignal,
): Promise<boolean> {
  const user = getFirebaseAuth().currentUser;
  // The token says whose events these are, so it has to be their own.
  if (user?.uid !== accountID) {
    return false;
  }
  // The environment also decides which server `getKirokuApiRoot` names.
  const [token, environment] = await Promise.all([
    user.getIdToken(),
    getEnvironment(),
  ]);
  if (signal.aborted) {
    return false;
  }
  const now = Date.now();
  const response = await fetch(
    `${ApiUtils.getKirokuApiRoot()}${KIROKU_DIRECT_PATHS.EVENTS}`,
    {
      method: 'post',
      headers: {
        Authorization: `Bearer ${token}`,
        // eslint-disable-next-line @typescript-eslint/naming-convention -- HTTP header name
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        app_version: pkg.version,
        device_platform: DEVICE_PLATFORMS[getPlatform()],
        install: INSTALLS[environment],
        events: events.map(({id, name, at, props}) => ({
          id,
          name,
          // An age and not a time, so a wrong clock on the device doesn't
          // matter. One that was set back in between can't make it negative.
          age_ms: Math.max(0, now - at),
          props,
        })),
      }),
      signal,
      // On web, let it finish when the page it started from is closed.
      keepalive: true,
    },
  );
  return response.ok || !isWorthAnotherTry(response.status);
}

/**
 * Send one batch, beside the API layer: the write queue would hold a drink
 * behind a stuck event, and the shared request layer signs the user out on a
 * 401 and raises an alert on a 400 (docs/experiments.md §3.2).
 *
 * Resolves to whether the server is done with the batch, by taking it or by
 * refusing it for good. `false` means it's worth sending again. Never rejects,
 * and always settles: neither a token refresh nor `fetch` has a timeout of its
 * own.
 */
async function sendEvents(
  events: WaitingProductEvent[],
  accountID: UserID,
  controller: AbortController,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>(resolve => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(false);
    }, SEND_TIMEOUT_MS);
  });
  try {
    return await Promise.race([
      postEvents(events, accountID, controller.signal),
      timeout,
    ]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export default sendEvents;
