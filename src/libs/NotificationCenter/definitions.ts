import {getDefaultSessionName} from '@libs/SessionName';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {NotificationRecord, NotificationType} from '@src/types/onyx';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import type {NotificationDefinition, NotificationTextContext} from './types';

const {TYPE} = CONST.NOTIFICATIONS;

/** Opens the profile of whoever did it. */
function getActorRoute(record: NotificationRecord) {
  return record.actor_id ? ROUTES.PROFILE.getRoute(record.actor_id) : undefined;
}

/**
 * The name of the session a record is about: the typed one, or the default one
 * worked out from its start, as everywhere a session has no name.
 */
function getRecordSessionName(
  {params}: NotificationRecord,
  {preferredLocale, timezone}: NotificationTextContext,
): string | undefined {
  if (params?.sessionName) {
    return params.sessionName;
  }
  const startTime = Number(params?.startTime);
  if (!Number.isFinite(startTime) || startTime <= 0) {
    return undefined;
  }
  return getDefaultSessionName(
    {
      start_time: startTime,
      timezone: (params?.timezone as SelectedTimezone | undefined) ?? timezone,
      // It was running until the server closed it, so its start is a real
      // clock reading: "Friday night", not just "Friday".
      type: CONST.SESSION.TYPES.LIVE,
    },
    preferredLocale,
  );
}

/**
 * Every type of notification this build can show, one entry each.
 *
 * To add one:
 *  1. kiroku-api: add the type to `lib/notifications/registry.ts` and emit it.
 *  2. Here: add it to `CONST.NOTIFICATIONS.TYPE`; the compiler then asks for its
 *     entry below. Its texts go under `notificationCenter.text` in the language
 *     files. Give it the `flag` of the feature it belongs to.
 *  3. If it asks for an answer, mark it `isWaiting` and write the hook that
 *     turns the pending data into rows, next to the ones in
 *     `src/hooks/useWaitingNotifications`.
 */
const NOTIFICATION_DEFINITIONS: Record<
  NotificationType,
  NotificationDefinition
> = {
  [TYPE.FRIEND_REQUEST_RECEIVED]: {
    sender: 'actor',
    isWaiting: true,
    getText: () => undefined,
  },
  [TYPE.FRIEND_REQUEST_ACCEPTED]: {
    sender: 'actor',
    getText: (_record, {translate}) =>
      translate('notificationCenter.text.friendRequestAccepted'),
    getRoute: getActorRoute,
  },
  [TYPE.FRIEND_VIA_INVITE_LINK]: {
    sender: 'actor',
    getText: (_record, {translate}) =>
      translate('notificationCenter.text.friendViaInviteLink'),
    getRoute: getActorRoute,
  },
  [TYPE.SESSION_INVITE]: {
    sender: 'actor',
    isWaiting: true,
    getText: () => undefined,
  },
  [TYPE.SESSION_AUTO_CLOSED]: {
    sender: 'kiroku',
    getText: (record, context) => {
      const sessionName = getRecordSessionName(record, context);
      return sessionName
        ? context.translate('notificationCenter.text.sessionAutoClosed', {
            sessionName,
          })
        : undefined;
    },
    getRoute: ({params}) =>
      params?.sessionId
        ? ROUTES.DRINKING_SESSION_SUMMARY.getRoute(params.sessionId)
        : undefined,
    getSessionID: ({params}) => params?.sessionId,
  },
  [TYPE.ANNOUNCEMENT]: {
    sender: 'kiroku',
    getText: ({text}, {preferredLocale}) =>
      text?.[preferredLocale === CONST.LOCALES.CS_CZ ? 'cs' : 'en'] ?? text?.en,
  },
};

/**
 * The definition behind a record's type, or undefined for a type this build
 * doesn't know: the server is newer, and the record is skipped.
 */
function getNotificationDefinition(
  type: string,
): NotificationDefinition | undefined {
  return Object.prototype.hasOwnProperty.call(NOTIFICATION_DEFINITIONS, type)
    ? NOTIFICATION_DEFINITIONS[type as NotificationType]
    : undefined;
}

export default getNotificationDefinition;
export {NOTIFICATION_DEFINITIONS};
