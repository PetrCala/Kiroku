/**
 * Whether the browser has given this page the position since it was loaded.
 * Safari may go on answering `prompt` to a permission query after the user has
 * allowed it, so a position that came through is the better sign.
 */
let hasGrant = false;

/** `GeolocationPositionError.PERMISSION_DENIED` */
const PERMISSION_DENIED = 1;

/** Note that a position came through. */
function noteLocationRead(): void {
  hasGrant = true;
}

/** Note that one didn't. Only a denial says anything about the permission. */
function noteLocationError(error: Pick<GeolocationPositionError, 'code'>) {
  if (error.code === PERMISSION_DENIED) {
    hasGrant = false;
  }
}

function hasReadLocation(): boolean {
  return hasGrant;
}

export {hasReadLocation, noteLocationError, noteLocationRead};
