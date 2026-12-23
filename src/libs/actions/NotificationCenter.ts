import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import type {
  MarkNotificationsSeenParams,
  OpenNotificationsParams,
} from '@libs/API/parameters';
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as NetworkStore from '@libs/Network/NetworkStore';
import {getNewestTime} from '@libs/NotificationCenter/list';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {NotificationsData} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import type Response from '@src/types/onyx/Response';

/**
 * How asking for a page went. `outdated` is an older page that came, but onto a
 * list that had been replaced meanwhile, so there may be a hole before it.
 */
type NotificationsRead = 'done' | 'failed' | 'outdated';

// The records the device holds.
let heldItems: NotificationsData['items'];

// The cursor the held list ends with, and the one it ended with before that.
// Kept here and not in the screen, which can miss a change between two renders.
let heldCursor: string | undefined;
let previousCursor: string | undefined;

// Settles once storage has said what the device holds. It may not have by the
// first read: on phones this module is only loaded when somebody calls it.
const storageRead = new Promise<void>(resolve => {
  Onyx.connectWithoutView({
    key: ONYXKEYS.NOTIFICATIONS,
    callback: data => {
      resolve();
      heldItems = data?.items;
      const cursor = data?.next_cursor;
      if (cursor === heldCursor) {
        return;
      }
      previousCursor = heldCursor;
      heldCursor = cursor;
    },
  });
});

// The server answered 404: it's one from before the notification center. Asked
// again when the list opens, but never told what was seen.
let isMissingOnServer = false;

// The latest time on its way to the server. The bell and the list can both find
// that it missed one, and only the first of them sends it.
let seenAtOnItsWay: Timestamp = 0;

function isNotFound(error: unknown): boolean {
  return (
    error instanceof HttpsError &&
    Number(error.status) === CONST.HTTP_STATUS.NOT_FOUND
  );
}

/**
 * Sends the request for the newest page, which replaces the list, and then puts
 * back what came live while it was on its way. That's only what is newer than
 * the whole page and than all that was held before. Anything else the page
 * lacks is gone, because the server says so.
 */
async function keepLiveRecords(
  send: () => Promise<Response | void>,
): Promise<Response | void> {
  await storageRead;
  const newestBefore = getNewestTime(heldItems);
  let previous: NotificationsData['items'];
  let latest: NotificationsData['items'];
  const connection = Onyx.connectWithoutView({
    key: ONYXKEYS.NOTIFICATIONS,
    // Without the stored value, Onyx also reports a write that changes nothing.
    // So once there's an answer, the last write was the page, and `previous` is
    // the list it replaced, without what was removed live by then.
    initWithStoredValues: false,
    callback: data => {
      previous = latest;
      latest = data?.items;
    },
  });
  try {
    const response = await send();
    const page = response?.onyxData?.find(
      ({key, onyxMethod}) =>
        key === ONYXKEYS.NOTIFICATIONS && onyxMethod === Onyx.METHOD.SET,
    )?.value as NotificationsData | undefined;
    const newest = Math.max(newestBefore, getNewestTime(page?.items));
    const live = Object.entries(previous ?? {}).filter(
      ([, record]) => record.created_at > newest,
    );
    if (page && live.length > 0) {
      Onyx.merge(ONYXKEYS.NOTIFICATIONS, {items: Object.fromEntries(live)});
    }
    return response;
  } finally {
    Onyx.disconnect(connection);
  }
}

/**
 * Read one page of the notification list (docs/notifications.md, 4.2). Without
 * `before` it's the newest page, which REPLACES `notifications`, except for what
 * came live meanwhile. Later pages merge into it, and bring the next
 * `next_cursor` along.
 *
 * A 404 for the newest page counts as an answer: it's a server from before the
 * notification center, which has nothing to list. Anything else that goes wrong
 * says nothing about what there is.
 */
async function openNotifications(before?: string): Promise<NotificationsRead> {
  const parameters: OpenNotificationsParams = {
    limit: CONST.NOTIFICATIONS.PAGE_SIZE,
    before,
  };
  const send = () =>
    // Not typed as a `READ`: that swallows the refusal, and with it the status.
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      READ_COMMANDS.OPEN_NOTIFICATIONS,
      parameters,
    );
  try {
    const response = await (before === undefined
      ? keepLiveRecords(send)
      : send());
    if (!response) {
      return 'failed';
    }
  } catch (error) {
    if (!isNotFound(error)) {
      return 'failed';
    }
    isMissingOnServer = true;
    return before === undefined ? 'done' : 'failed';
  }
  isMissingOnServer = false;
  if (before === undefined) {
    return 'done';
  }
  // An older page moves the cursor on. One that doesn't would be asked for again
  // and again.
  if (heldCursor === before) {
    return 'failed';
  }
  // If the list ended with something else until the page came, app open replaced
  // it while the page was loading.
  return previousCursor === before ? 'done' : 'outdated';
}

/**
 * Tell the server up to when the list was seen. Not through the write queue: the
 * drinks somebody logs wait in it, and a server that can't take this would hold
 * them up. If it fails nobody is told, and nothing here tries again. The bell
 * and the list do, once each time (`useSeenCatchUp`).
 */
async function reportNotificationsSeen(seenAt: Timestamp): Promise<void> {
  if (
    isMissingOnServer ||
    NetworkStore.isOffline() ||
    seenAt <= seenAtOnItsWay
  ) {
    return;
  }
  seenAtOnItsWay = seenAt;
  const parameters: MarkNotificationsSeenParams = {seenAt};
  try {
    // eslint-disable-next-line rulesdir/no-api-side-effects-method -- see above
    await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.MARK_NOTIFICATIONS_SEEN,
      parameters,
    );
  } catch (error) {
    if (isNotFound(error)) {
      isMissingOnServer = true;
    }
  }
  if (seenAtOnItsWay === seenAt) {
    seenAtOnItsWay = 0;
  }
}

/**
 * The user has the list in front of them, up to the notification created at
 * `seenAt`. Kept on the device at once, which clears the bell and stays whatever
 * the server says, and then told to the server.
 */
function markNotificationsSeen(userID: UserID, seenAt: Timestamp) {
  Onyx.merge(ONYXKEYS.NOTIFICATIONS_SEEN_AT, {[userID]: seenAt});
  reportNotificationsSeen(seenAt);
}

export {markNotificationsSeen, openNotifications, reportNotificationsSeen};
export type {NotificationsRead};
