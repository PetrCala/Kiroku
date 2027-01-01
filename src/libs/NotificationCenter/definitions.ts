import getLocalizedText from '@libs/getLocalizedText';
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
 * worked out from its start, as everywhere a session has no name. The session is
 * the reader's own, so their day start counts.
 */
function getRecordSessionName(
  {params}: NotificationRecord,
  {preferredLocale, timezone, dayStartHour}: NotificationTextContext,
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
    dayStartHour,
    preferredLocale,
  );
}

/**
 * The name of the group a record is about: today's, or the one it had then
 * while the user's groups haven't loaded. Undefined for a group the user is no
 * longer in, which hides the row (docs/groups.md, 7).
 */
function getRecordGroupName(
  {params}: NotificationRecord,
  {groups}: NotificationTextContext,
): string | undefined {
  if (!params?.groupId) {
    return undefined;
  }
  return groups ? groups[params.groupId]?.name : params.groupName;
}

/** Opens the group. */
function getGroupRoute({params}: NotificationRecord) {
  return params?.groupId ? ROUTES.GROUP.getRoute(params.groupId) : undefined;
}

/** What the user became. Undefined for a role nobody is told about. */
function getGroupRoleTextPath(role: string | undefined) {
  if (role === CONST.GROUP.ROLE.OWNER) {
    return 'notificationCenter.text.groupOwner';
  }
  return role === CONST.GROUP.ROLE.ADMIN
    ? 'notificationCenter.text.groupAdmin'
    : undefined;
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
  // No server ever writes a record of these two, on purpose: who is near whom
  // stays in memory (docs/nearby-join.md).
  [TYPE.FRIEND_NEARBY]: {
    sender: 'actor',
    isWaiting: true,
    flag: 'NEARBY_FRIENDS',
    getText: () => undefined,
  },
  [TYPE.FRIEND_NEARBY_ASK]: {
    sender: 'actor',
    isWaiting: true,
    flag: 'NEARBY_FRIENDS',
    getText: () => undefined,
  },
  [TYPE.JOINED_INVITE]: {
    sender: 'actor',
    flag: 'JOINED_SESSIONS',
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
  [TYPE.GROUP_INVITE]: {
    sender: 'actor',
    flag: 'GROUPS',
    isWaiting: true,
    getText: () => undefined,
  },
  [TYPE.GROUP_MEMBER_JOINED]: {
    sender: 'actor',
    flag: 'GROUPS',
    getText: (record, context) => {
      const groupName = getRecordGroupName(record, context);
      return groupName
        ? context.translate('notificationCenter.text.groupMemberJoined', {
            groupName,
          })
        : undefined;
    },
    getRoute: getGroupRoute,
  },
  [TYPE.GROUP_ROLE_CHANGED]: {
    // Nobody may have done it: the server picks an owner when the last one goes.
    sender: 'kiroku',
    flag: 'GROUPS',
    getText: (record, context) => {
      const groupName = getRecordGroupName(record, context);
      const textPath = getGroupRoleTextPath(record.params?.role);
      return groupName && textPath
        ? context.translate(textPath, {groupName})
        : undefined;
    },
    getRoute: getGroupRoute,
  },
  [TYPE.ANNOUNCEMENT]: {
    sender: 'kiroku',
    getText: ({text}, {preferredLocale}) =>
      getLocalizedText(text, preferredLocale),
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
