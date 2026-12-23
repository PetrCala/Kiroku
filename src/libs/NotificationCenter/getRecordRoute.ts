import {getNotificationRoute} from '@userActions/PushNotification';
import type {Route} from '@src/ROUTES';
import type {NotificationRecord} from '@src/types/onyx';
import getNotificationDefinition from './definitions';

/**
 * Where a tap on a record's row goes: what its type says, or else its own
 * `path`, put through the check a push's path goes through. Undefined when
 * neither leads anywhere, and the row isn't pressable then.
 */
function getRecordRoute(record: NotificationRecord): Route | undefined {
  return (
    getNotificationDefinition(record.type)?.getRoute?.(record) ??
    getNotificationRoute({path: record.path})
  );
}

export default getRecordRoute;
