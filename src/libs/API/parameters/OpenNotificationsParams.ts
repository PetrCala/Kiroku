/**
 * Params for one page of the notification list
 * (`GET /v1/notifications?limit=&before=`), newest first.
 */
type OpenNotificationsParams = {
  /** Page size, 1 to 50. */
  limit: number;

  /** `NotificationsData.next_cursor`. Omitted for the newest page. */
  before?: string;
};

export default OpenNotificationsParams;
