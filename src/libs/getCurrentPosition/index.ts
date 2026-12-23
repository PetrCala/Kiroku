import * as Location from 'expo-location';
import type {GetCurrentPosition} from './types';

const LOCATION_TIMEOUT_MS = 5000;

const getCurrentPosition: GetCurrentPosition = async () => {
  try {
    // If the timeout wins the race, getCurrentPositionAsync keeps running and
    // may reject later with no awaiter; swallow that to avoid an unhandled
    // rejection. The catch returns null so the race still resolves cleanly.
    const positionPromise = Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    }).catch(() => null);
    const timeoutPromise = new Promise<null>(resolve => {
      setTimeout(() => resolve(null), LOCATION_TIMEOUT_MS);
    });
    const result = await Promise.race([positionPromise, timeoutPromise]);
    if (!result) {
      return null;
    }
    return {
      latitude: result.coords.latitude,
      longitude: result.coords.longitude,
      accuracy:
        typeof result.coords.accuracy === 'number'
          ? result.coords.accuracy
          : undefined,
      timestamp: result.timestamp ?? Date.now(),
      isMocked: result.mocked === true,
    };
  } catch {
    return null;
  }
};

export default getCurrentPosition;
