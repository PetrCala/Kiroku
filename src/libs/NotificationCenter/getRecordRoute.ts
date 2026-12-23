import {getNotificationRoute} from '@userActions/PushNotification';
import type {Route} from '@src/ROUTES';
import type {DrinkingSessionList, NotificationRecord} from '@src/types/onyx';
import getNotificationDefinition from './definitions';

/**
 * Where a tap on a record's row goes: what its type says, or else its own
 * `path`, put through the check a push's path goes through. Undefined when
 * neither leads anywhere, or when it's about a session that isn't among
 * `sessions`, the user's own. The row isn't pressable then.
 */
function getRecordRoute(
  record: NotificationRecord,
  sessions?: DrinkingSessionList,
): Route | undefined {
  const definition = getNotificationDefinition(record.type);
  const sessionID = definition?.getSessionID?.(record);
  if (sessionID && !sessions?.[sessionID]) {
    return undefined;
  }
  return (
    definition?.getRoute?.(record) ?? getNotificationRoute({path: record.path})
  );
}

export default getRecordRoute;
