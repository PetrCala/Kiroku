import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {Timestamp, UserID} from './OnyxCommon';

/** A notification's id. They sort by time, newest last. */
type NotificationId = string;

/** What a notification is about */
type NotificationType = ValueOf<typeof CONST.NOTIFICATIONS.TYPE>;

/**
 * One notification as kiroku-api stores and sends it (docs/notifications.md,
 * 4.1). Something Kiroku announces to everybody has the same shape, with its
 * `text` along.
 */
type NotificationRecord = {
  /** The notification's id, and its key in `NotificationsData.items` */
  id: NotificationId;

  /**
   * What it's about. A string, because the server may know a type this build
   * doesn't; `getNotificationDefinition` tells them apart.
   */
  type: string;

  /**
   * `<type>:<subject id>`, one record per key at most. What ties a record to
   * the pending request or invite that is shown for it. An announcement has none.
   */
  key?: string;

  /** When it happened (ms) */
  created_at: Timestamp;

  /** Who did it. Absent for Kiroku's own */
  actor_id?: UserID;

  /** Where a tap goes, in the form a push carries */
  path?: string;

  /** What the text needs beyond the actor, for example a session's name */
  params?: Record<string, string>;

  /** An announcement's text, in every language of the app */
  text?: Record<string, string>;

  /** After this an announcement is no longer shown (ms) */
  expires_at?: Timestamp;

  /** An announcement only for this version of the app and later ones */
  min_version?: string;
};

/** The user's notification list on this device. */
type NotificationsData = {
  /** Every loaded notification. A map, so it has no order of its own */
  items?: Record<NotificationId, NotificationRecord>;

  /** When the list was last opened, as the server knows it (ms). Absent: never */
  seen_at?: Timestamp;

  /** `before` for the next page, opaque to the app. Absent at the end */
  next_cursor?: string;
};

/** When each signed-in user of this device last opened their list (ms). */
type NotificationsSeenAt = Record<UserID, Timestamp>;

export default NotificationsData;
export type {
  NotificationId,
  NotificationRecord,
  NotificationsSeenAt,
  NotificationType,
};
