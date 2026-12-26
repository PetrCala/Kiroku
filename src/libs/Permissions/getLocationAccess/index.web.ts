import {getLastLocationAnswer} from '@libs/Permissions/browserLocationGrant';
import type {GetLocationAccess} from './types';

/** What the browser says about the permission. Undefined if it won't. */
async function getPermissionState(): Promise<PermissionState | undefined> {
  try {
    const status = await navigator.permissions.query({name: 'geolocation'});
    return status.state;
  } catch {
    return undefined;
  }
}

/**
 * Browsers have one grant, and don't say how good the position will be. Without
 * a clear answer, what came of asking since the page was loaded counts
 * (`browserLocationGrant`). Nothing has asked yet right after a reload, and
 * then it can't be told: the user may well have allowed it before.
 */
const getLocationAccess: GetLocationAccess = async () => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return 'none';
  }
  const state = await getPermissionState();
  if (state === 'granted') {
    return 'precise';
  }
  if (state === 'denied') {
    return 'none';
  }
  const lastAnswer = getLastLocationAnswer();
  if (!lastAnswer) {
    return 'unknown';
  }
  return lastAnswer === 'granted' ? 'precise' : 'none';
};

export default getLocationAccess;
