import * as Location from 'expo-location';
import type {GetLocationAccess} from './types';

/**
 * `checkPermission('location')` answers whether a drink can be tagged. This one
 * tells apart the two grants Android has.
 *
 * iOS has them too ("Precise Location" off), but neither library reports it
 * without another native handler in the Podfile, so there it reads as
 * `precise`. What gives it away on iOS is the position itself, which is
 * kilometres off (`getNearbyCell`).
 */
const getLocationAccess: GetLocationAccess = async () => {
  try {
    const {granted, android} = await Location.getForegroundPermissionsAsync();
    if (!granted) {
      return 'none';
    }
    return android?.accuracy === 'coarse' ? 'approximate' : 'precise';
  } catch {
    return 'none';
  }
};

export default getLocationAccess;
