import * as Localize from '@libs/Localize';
import type {PermissionKey} from './types';

const permissionsMessages: Record<PermissionKey, Record<string, string>> = {
  camera: {
    title: Localize.translateLocal('permissions.camera.title'),
    message: Localize.translateLocal('permissions.camera.message'),
  },
  notifications: {
    title: Localize.translateLocal('permissions.notifications.title'),
    message: Localize.translateLocal('permissions.notifications.message'),
  },
  location: {
    title: Localize.translateLocal('permissions.location.title'),
    message: Localize.translateLocal('permissions.location.message'),
  },
};

export default permissionsMessages;
