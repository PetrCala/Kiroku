import type {Permission, PermissionStatus} from 'react-native';
import type {
  Permission as RNPermission,
  PermissionStatus as RNPermissionStatus,
} from 'react-native-permissions';
import type Platform from '@libs/getPlatform/types';

type PermissionKey = 'camera' | 'location' | 'notifications';

type PermissionValue = Permission | RNPermission;

type PermissionEntry = Partial<Record<Platform, PermissionValue>>;

type GeneralPermissionStatus = PermissionStatus | RNPermissionStatus;

export type {
  GeneralPermissionStatus,
  PermissionEntry,
  PermissionValue,
  PermissionKey,
};
