import type {Permission, Rationale, PermissionStatus} from 'react-native';
import {Platform, PermissionsAndroid, Linking} from 'react-native';
import showAlert from '@components/Alert';
import type {
  Permission as RNPermission,
  PermissionStatus as RNPermissionStatus,
} from 'react-native-permissions';
import {request, requestNotifications} from 'react-native-permissions';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
import * as Localize from '@libs/Localize';
import {
  AndroidFilePermissions,
  permissionIsDenied,
  permissionIsGranted,
} from './PermissionsUtils';
import permissionsMap from './PermissionsMap';
import permissionsMessages from './PermissionsMessages';
import type {
  GeneralPermissionStatus,
  PermissionKey,
  PermissionValue,
} from './types';

const openSettings = () => {
  Linking.openSettings();
};

/**
 * Android permission check to store/read images
 */
async function hasAndroidFilePermission(): Promise<boolean> {
  // On Android API Level 33 and above, these permissions do nothing and always return 'never_ask_again'
  // More info here: https://stackoverflow.com/a/74296799
  if (Number(Platform.Version) >= 33) {
    return Promise.resolve(true);
  }

  // Read and write permission
  const writePromise = PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
  );
  const readPromise = PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
  );

  return Promise.all([writePromise, readPromise]).then(
    ([hasWritePermission, hasReadPermission]) => {
      if (hasWritePermission && hasReadPermission) {
        return true; // Return true if permission is already given
      }

      // Ask for permission if not given
      return PermissionsAndroid.requestMultiple([
        PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE,
        PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
      ]).then(
        status =>
          status['android.permission.READ_EXTERNAL_STORAGE'] === 'granted' &&
          status['android.permission.WRITE_EXTERNAL_STORAGE'] === 'granted',
      );
    },
  );
}

/**
 * Ask Android for the precise and the approximate position together. Android 12
 * and later may ignore a request for the precise one alone. Resolves to the
 * answer for the precise one: someone who allows only the approximate position
 * counts as not granted, as before.
 *
 * There is no `rationale` for a request that names two permissions. The app
 * explains itself before it asks.
 */
async function requestLocationAndroid(): Promise<PermissionStatus> {
  const {ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION} =
    PermissionsAndroid.PERMISSIONS;
  const statuses = await PermissionsAndroid.requestMultiple([
    ACCESS_FINE_LOCATION,
    ACCESS_COARSE_LOCATION,
  ]);
  return statuses[ACCESS_FINE_LOCATION];
}

const requestPermissionAndroid = async (
  permission: Permission,
  permissionType: PermissionKey,
): Promise<PermissionStatus> => {
  try {
    // Handle android file permissions separately
    if (AndroidFilePermissions.includes(permission)) {
      const hasPermission = await hasAndroidFilePermission();
      if (hasPermission) {
        return PermissionsAndroid.RESULTS.GRANTED;
      }
      return PermissionsAndroid.RESULTS.DENIED;
    }
    if (permissionType === 'location') {
      return await requestLocationAndroid();
    }
    const rationale: Rationale = {
      title: permissionsMessages[permissionType].title,
      message: permissionsMessages[permissionType].message,
      buttonNeutral: Localize.translateLocal('common.askMeLater'),
      buttonNegative: Localize.translateLocal('common.cancel'),
      buttonPositive: Localize.translateLocal('common.ok'),
    };
    // const status = await PermissionsAndroid.request(permission, rationale);
    const status = await PermissionsAndroid.request(permission, rationale);
    return status; // status === PermissionsAndroid.RESULTS.GRANTED;
  } catch (err) {
    return PermissionsAndroid.RESULTS.DENIED;
  }
};

const requestPermissionIOS = async (
  permission: RNPermission,
): Promise<RNPermissionStatus> => {
  const status = await request(permission);
  return status; // status === RESULTS.GRANTED;
};

const requestNotificationsPermissionIOS =
  async (): Promise<RNPermissionStatus> => {
    const response = await requestNotifications(['alert', 'sound']);
    return response.status;
  };

/**
 * Requests a specific permission.
 * @param permissionType - The type of permission to request.
 * @param options.shouldAlertOnDenial - Whether to follow a denial with an alert
 * pointing to Settings. Pass false for optional features, where the user's
 * "Don't Allow" is a fine answer and nagging them about it is not.
 * @returns A promise that resolves to a boolean indicating whether the permission was granted.
 */
const requestPermission = async (
  permissionType: PermissionKey,
  {shouldAlertOnDenial = true}: {shouldAlertOnDenial?: boolean} = {},
) => {
  const currentPlatform = getPlatform();
  const permission: PermissionValue | undefined =
    permissionsMap[permissionType][currentPlatform];

  const isAndroid = currentPlatform === CONST.PLATFORM.ANDROID;
  const isIOS = currentPlatform === CONST.PLATFORM.IOS;

  let status: GeneralPermissionStatus = 'unavailable';

  if (isAndroid) {
    status = await requestPermissionAndroid(
      permission as Permission,
      permissionType,
    );
  } else if (isIOS && permissionType === 'notifications') {
    status = await requestNotificationsPermissionIOS();
  } else if (isIOS) {
    status = await requestPermissionIOS(permission as RNPermission);
  }

  const isGranted = permissionIsGranted(status);

  if (!isGranted && shouldAlertOnDenial) {
    const restrictedAccess = permissionIsDenied(status);
    if (restrictedAccess) {
      showAlert(
        Localize.translateLocal('permissions.permissionDenied'),
        Localize.translateLocal('permissions.appNeedsAccess'),
        [
          {text: Localize.translateLocal('common.cancel'), style: 'cancel'},
          {
            text: Localize.translateLocal('permissions.openSettings'),
            onPress: openSettings,
          },
        ],
      );
    } else {
      showAlert(
        Localize.translateLocal('permissions.permissionDenied'),
        Localize.translateLocal('permissions.youNeedToGrantPermission'),
      );
    }
  }

  return isGranted;
};

export default requestPermission;
