import {
  noteLocationError,
  noteLocationRead,
} from '@libs/Permissions/browserLocationGrant';
import type {DevicePosition, GetCurrentPosition} from './types';

const LOCATION_TIMEOUT_MS = 5000;

/**
 * Native uses expo-location; the browser has no such module, so the position
 * comes from `navigator.geolocation`. Unlike native, the browser owns the
 * permission prompt, so a call without a grant shows it.
 */
const getCurrentPosition: GetCurrentPosition = () => {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null);
  }
  return new Promise<DevicePosition | null>(resolve => {
    let settled = false;
    const settle = (value: DevicePosition | null) => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(value);
    };
    // Guard the worst case where neither callback fires. getCurrentPosition's
    // own `timeout` covers the success/error path, but this mirrors the native
    // race so a hung lookup can never block the caller.
    setTimeout(() => settle(null), LOCATION_TIMEOUT_MS);
    navigator.geolocation.getCurrentPosition(
      position => {
        noteLocationRead();
        settle({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy:
            typeof position.coords.accuracy === 'number'
              ? position.coords.accuracy
              : undefined,
          timestamp: position.timestamp ?? Date.now(),
          isMocked: false,
        });
      },
      error => {
        noteLocationError(error);
        settle(null);
      },
      {enableHighAccuracy: false, timeout: LOCATION_TIMEOUT_MS, maximumAge: 0},
    );
  });
};

export default getCurrentPosition;
