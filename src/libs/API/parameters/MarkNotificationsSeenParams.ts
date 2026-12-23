/** Params for `POST /v1/notifications/seen`. */
type MarkNotificationsSeenParams = {
  /** When the newest notification the user has seen was created (ms). */
  seenAt: number;
};

export default MarkNotificationsSeenParams;
