import checkPermission from '@libs/Permissions/checkPermission';
import type {GetLocationAccess} from './types';

/** Browsers have one grant, and don't say how good the position will be. */
const getLocationAccess: GetLocationAccess = async () =>
  (await checkPermission('location')) ? 'precise' : 'none';

export default getLocationAccess;
