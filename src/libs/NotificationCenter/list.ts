import semver from 'semver';
import {isBlocked} from '@libs/BlockUtils';
import type {FeatureFlag} from '@libs/FeatureFlags';
import CONST from '@src/CONST';
import type {
  NotificationId,
  NotificationRecord,
  NotificationsData,
} from '@src/types/onyx';
import type {Timestamp, UserList} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import getNotificationDefinition from './definitions';
import type {
  NotificationDefinition,
  NotificationTextContext,
  WaitingNotification,
} from './types';

/** A record that has a row of its own, under "New" or "Earlier". */
type ToldNotification = {
  record: NotificationRecord;
  sender: NotificationDefinition['sender'];

  /** The second line */
  text: string;
};

/** A row under "Waiting for you", with the record that says when it came. */
type WaitingEntry = {
  notification: WaitingNotification;

  /** Absent for a request from before there were records, or one long gone */
  record?: NotificationRecord;
};

type NotificationList = {
  /**
   * In the order `useWaitingNotifications` gives them, except that friend
   * requests are newest first
   */
  waiting: WaitingEntry[];

  /** Newest first */
  told: ToldNotification[];
};

type NotificationListOptions = {
  waiting: WaitingNotification[];

  /** The people the user has blocked */
  blocked: UserList | undefined;

  isFlagEnabled: (flag: FeatureFlag) => boolean;

  /** This build's version, for announcements meant for a later one */
  appVersion: string;

  now: Timestamp;
  isOffline: boolean;
  textContext: NotificationTextContext;
};

/** Whether an announcement has run out, or is about a later version. */
function isAnnouncementOff(
  {expires_at: expiresAt, min_version: minVersion}: NotificationRecord,
  appVersion: string,
  now: Timestamp,
): boolean {
  if (expiresAt !== undefined && expiresAt <= now) {
    return true;
  }
  // `coerce` drops the build number, and reads "1.1" as 1.1.0.
  const required = semver.coerce(minVersion);
  const current = semver.coerce(appVersion);
  return !!required && !!current && semver.lt(current, required);
}

/**
 * Declined, and the server is being told: `OfflineWithFeedback` has already
 * taken the row off the screen, so it isn't counted either. It's back if the
 * server refuses.
 */
function isLeaving(
  {pendingAction, errors}: WaitingNotification,
  isOffline: boolean,
): boolean {
  return (
    pendingAction === CONST.RED_BRICK_ROAD_PENDING_ACTION.DELETE &&
    !isOffline &&
    isEmptyObject(errors)
  );
}

/** Newest first. Two of the same moment keep a steady order by their ids. */
function compareNewestFirst(a: ToldNotification, b: ToldNotification): number {
  if (a.record.created_at !== b.record.created_at) {
    return b.record.created_at - a.record.created_at;
  }
  return a.record.id < b.record.id ? 1 : -1;
}

/**
 * Pending friend requests carry no time, so they come in the order of the user
 * ids. Their records know when each one came: newest first, and those without a
 * record last. Every other row keeps its place.
 */
function sortFriendRequests(waiting: WaitingEntry[]): WaitingEntry[] {
  const isRequest = ({notification}: WaitingEntry) =>
    notification.type === CONST.NOTIFICATIONS.TYPE.FRIEND_REQUEST_RECEIVED;
  const requests = waiting
    .filter(isRequest)
    .sort((a, b) => (b.record?.created_at ?? 0) - (a.record?.created_at ?? 0));
  return waiting.map(entry =>
    isRequest(entry) ? (requests.shift() ?? entry) : entry,
  );
}

/**
 * What there is to show, and so also what there is to count: the one place that
 * decides which records this build and this user get to see. The bell and the
 * list both start here, so the number is never about something the list hides.
 * A person without a profile is no reason to leave a row out: only the list
 * knows about profiles, and the two would disagree.
 *
 * Left out: types this build doesn't know, types whose feature is off, people
 * the user has blocked, announcements that ran out or are about a later
 * version, records without what their text needs, and the record of a request
 * or an invite that is no longer waiting.
 */
function getNotificationList(
  items: NotificationsData['items'],
  options: NotificationListOptions,
): NotificationList {
  const {blocked, isFlagEnabled, appVersion, now, isOffline, textContext} =
    options;
  const isTypeOff = (type: string) => {
    const definition = getNotificationDefinition(type);
    return (
      !definition || (!!definition.flag && !isFlagEnabled(definition.flag))
    );
  };
  const isActorBlocked = (actorID: string | undefined) =>
    !!actorID && isBlocked(blocked, actorID);

  const waiting: WaitingEntry[] = options.waiting
    .filter(
      notification =>
        !isTypeOff(notification.type) &&
        !isActorBlocked(notification.actorID) &&
        !isLeaving(notification, isOffline),
    )
    .map(notification => ({notification}));
  const waitingByKey = new Map(
    waiting.map(entry => [entry.notification.key, entry]),
  );

  const told: ToldNotification[] = [];
  Object.values(items ?? {}).forEach(record => {
    const definition = getNotificationDefinition(record.type);
    if (
      !definition ||
      isTypeOff(record.type) ||
      isActorBlocked(record.actor_id) ||
      isAnnouncementOff(record, appVersion, now)
    ) {
      return;
    }
    if (definition.isWaiting) {
      const entry = record.key ? waitingByKey.get(record.key) : undefined;
      if (entry && record.created_at > (entry.record?.created_at ?? 0)) {
        entry.record = record;
      }
      return;
    }
    if (definition.sender === 'actor' && !record.actor_id) {
      return;
    }
    const text = definition.getText(record, textContext);
    if (!text) {
      return;
    }
    told.push({record, sender: definition.sender, text});
  });

  return {
    waiting: sortFriendRequests(waiting),
    told: told.sort(compareNewestFirst),
  };
}

/**
 * When the list was last opened: the later of what the server knows and what
 * this device does. Zero means never.
 */
function getSeenAt(
  data: NotificationsData | undefined,
  seenOnDevice: Timestamp | undefined,
): Timestamp {
  return Math.max(data?.seen_at ?? 0, seenOnDevice ?? 0);
}

/** Whether a record arrived after the list was last opened. */
function isNew(
  record: NotificationRecord | undefined,
  seenAt: Timestamp,
): boolean {
  return !!record && record.created_at > seenAt;
}

/** The number on the bell. */
function countNew(
  {waiting, told}: NotificationList,
  seenAt: Timestamp,
): number {
  return [...waiting, ...told].filter(({record}) => isNew(record, seenAt))
    .length;
}

/** When the newest of these records was created. Zero without any. */
function getNewestTime(items: NotificationsData['items']): Timestamp {
  return Object.values(items ?? {}).reduce(
    (latest, {created_at: createdAt}) => Math.max(latest, createdAt),
    0,
  );
}

/**
 * What to report as seen while the list is on screen: the time of the newest
 * record held, shown or not, or undefined when that is known already. The
 * server's own time, never this device's, whose clock may be wrong.
 *
 * An announcement can turn out to be seen before it ever arrived. It comes with
 * a page, while the rest arrives live, so a later notification may have been
 * seen by then. It's in the list, under "Earlier", and was never counted. That
 * is accepted: it takes a list opened between two app opens.
 */
function getUnreportedSeenAt(
  items: Record<NotificationId, NotificationRecord> | undefined,
  seenAt: Timestamp,
): Timestamp | undefined {
  const newest = getNewestTime(items);
  return newest > seenAt ? newest : undefined;
}

export {
  countNew,
  getNewestTime,
  getNotificationList,
  getSeenAt,
  getUnreportedSeenAt,
  isNew,
};
export type {
  NotificationList,
  NotificationListOptions,
  ToldNotification,
  WaitingEntry,
};
