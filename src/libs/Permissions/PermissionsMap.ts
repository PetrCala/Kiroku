import {PERMISSIONS} from 'react-native-permissions';
import type {Permission as RNPermission} from 'react-native-permissions';
import type {PermissionEntry, PermissionKey} from './types';

const PermissionsMap: Record<PermissionKey, PermissionEntry> = {
  camera: {
    iOS: PERMISSIONS.IOS.CAMERA,
    Android: PERMISSIONS.ANDROID.CAMERA,
  },
  notifications: {
    iOS: undefined, // Handle through the checkNotifications, requestNotifications functions
    // POST_NOTIFICATIONS is not in the type definitions but exists on Android 13+
    Android: 'android.permission.POST_NOTIFICATIONS' as RNPermission,
  },
  location: {
    iOS: PERMISSIONS.IOS.LOCATION_WHEN_IN_USE,
    Android: PERMISSIONS.ANDROID.ACCESS_FINE_LOCATION,
  },
};

export default PermissionsMap;
