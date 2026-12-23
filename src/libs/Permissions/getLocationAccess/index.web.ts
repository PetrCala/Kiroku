import {hasReadLocation} from '@libs/Permissions/browserLocationGrant';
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
 * a clear answer, a position this page has already been given counts as a grant
 * (`browserLocationGrant`).
 */
const getLocationAccess: GetLocationAccess = async () => {
  const state = await getPermissionState();
  if (state === 'granted') {
    return 'precise';
  }
  return state !== 'denied' && hasReadLocation() ? 'precise' : 'none';
};

export default getLocationAccess;
