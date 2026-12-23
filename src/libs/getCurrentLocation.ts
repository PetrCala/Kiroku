import type {DrinkLocation} from '@src/types/onyx';
import getCurrentPosition from './getCurrentPosition';

/**
 * Resolve the device's current GPS fix as a DrinkLocation, or null if the OS
 * timed out, denied access at the call site, or threw. Never rejects: the
 * caller (a fire-and-forget capture path) must not block on this.
 *
 * Caller must have already verified permission via checkPermission('location');
 * this util does not re-check.
 */
async function getCurrentLocation(): Promise<DrinkLocation | null> {
  const position = await getCurrentPosition();
  if (!position) {
    return null;
  }
  const location: DrinkLocation = {
    latitude: position.latitude,
    longitude: position.longitude,
    capturedAt: position.timestamp,
  };
  // Only attach accuracy when the OS actually reported a number. Realtime
  // Database rejects writes containing `undefined`, so an undefined field
  // here would silently drop the entire location on the Firebase write.
  if (position.accuracy !== undefined) {
    location.accuracy = position.accuracy;
  }
  return location;
}

export default getCurrentLocation;
