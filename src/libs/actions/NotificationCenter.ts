import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import type {
  MarkNotificationsSeenParams,
  OpenNotificationsParams,
} from '@libs/API/parameters';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import {resolveDuplicationConflictAction} from './RequestConflictUtils';

/**
 * Read one page of the notification list (docs/notifications.md, 4.2). Without
 * `before` it's the newest page, which REPLACES `notifications`. Later pages
 * merge into it, and bring the next `next_cursor` along.
 *
 * Resolves to whether the server answered. A 404 counts: it's a server from
 * before the notification center, which has nothing to list. Anything else that
 * goes wrong says nothing about what there is.
 */
async function openNotifications(before?: string): Promise<boolean> {
  const parameters: OpenNotificationsParams = {
    limit: CONST.NOTIFICATIONS.PAGE_SIZE,
    before,
  };
  try {
    // Not typed as a `READ`: that swallows the refusal, and with it the status.
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    const response = await API.makeRequestWithSideEffects(
      READ_COMMANDS.OPEN_NOTIFICATIONS,
      parameters,
    );
    return !!response;
  } catch (error) {
    return (
      error instanceof HttpsError &&
      Number(error.status) === CONST.HTTP_STATUS.NOT_FOUND
    );
  }
}

/**
 * The user has the list in front of them, up to the notification created at
 * `seenAt`. Kept on the device at once, which clears the bell, and told to the
 * server through the queue, so it survives being offline. Only the latest one
 * matters: a call still waiting in the queue is replaced.
 *
 * There's nothing to undo if the server refuses, and nothing to tell: the user
 * has seen them. The queue drops the call, and what the device keeps stops the
 * list from sending the same one again.
 */
function markNotificationsSeen(userID: UserID, seenAt: Timestamp) {
  const parameters: MarkNotificationsSeenParams = {seenAt};
  API.write(
    WRITE_COMMANDS.MARK_NOTIFICATIONS_SEEN,
    parameters,
    {
      optimisticData: [
        {
          onyxMethod: Onyx.METHOD.MERGE,
          key: ONYXKEYS.NOTIFICATIONS_SEEN_AT,
          value: {[userID]: seenAt},
        },
      ],
    },
    {
      checkAndFixConflictingRequest: persistedRequests =>
        resolveDuplicationConflictAction(
          persistedRequests,
          request => request.command === WRITE_COMMANDS.MARK_NOTIFICATIONS_SEEN,
        ),
    },
  );
}

export {markNotificationsSeen, openNotifications};
