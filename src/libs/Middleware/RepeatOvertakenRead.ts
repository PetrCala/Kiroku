import type {OnyxCollection} from 'react-native-onyx';
import Onyx from 'react-native-onyx';
import {READ_COMMANDS} from '@libs/API/types';
import HttpUtils from '@libs/HttpUtils';
import Log from '@libs/Log';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import * as Request from '@libs/Request';
import * as SessionHistory from '@libs/SessionHistory';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  JoinedEntries,
  JoinedSession,
  SharedSession,
} from '@src/types/onyx';
import type OnyxRequest from '@src/types/onyx/Request';
import type Middleware from './types';

/** After this many the answer is taken as it is: at a busy table updates may
 *  never stop coming, and a device that missed some needs what it holds. */
const MAX_READS = 3;

const readsMade = new WeakMap<OnyxRequest, number>();

let sharedSessions: OnyxCollection<SharedSession>;
Onyx.connectWithoutView({
  key: ONYXKEYS.COLLECTION.SHARED_SESSION,
  waitForCollectionCallback: true,
  callback: value => {
    sharedSessions = value;
  },
});

let joinedSessions: OnyxCollection<JoinedSession>;
Onyx.connectWithoutView({
  key: ONYXKEYS.COLLECTION.JOINED_SESSION,
  waitForCollectionCallback: true,
  callback: value => {
    joinedSessions = value;
  },
});

let joinedEntries: OnyxCollection<JoinedEntries>;
Onyx.connectWithoutView({
  key: ONYXKEYS.COLLECTION.JOINED_ENTRIES,
  waitForCollectionCallback: true,
  callback: value => {
    joinedEntries = value;
  },
});

/**
 * Whether the device has the session, and not only a change pushed for it. Of
 * the sessions in a link such a change is one of them whole, which an older
 * answer would take back.
 */
function isSessionHeld({command, data}: OnyxRequest): boolean {
  if (command === READ_COMMANDS.OPEN_JOINED_ENTRIES) {
    const entriesKey =
      `${ONYXKEYS.COLLECTION.JOINED_ENTRIES}${String(data?.joinedId)}` as const;
    return !!joinedEntries?.[entriesKey];
  }
  if (command === READ_COMMANDS.OPEN_JOINED_SESSION) {
    const joinedKey =
      `${ONYXKEYS.COLLECTION.JOINED_SESSION}${String(data?.joinedId)}` as const;
    return !!joinedSessions?.[joinedKey]?.id;
  }
  const key =
    `${ONYXKEYS.COLLECTION.SHARED_SESSION}${String(data?.sessionId)}` as const;
  return !!sharedSessions?.[key]?.members;
}

/**
 * Reads a shared session again when an update overtook the first read. So with
 * the link between joined ones, whose members come and go the same way, and with
 * the sessions in it, where an older answer would also bring back one that was
 * just made private.
 *
 * The answer is the whole session as the server had it when it read it, and it
 * is merged over what the device holds. On a slow connection the session can
 * move on meanwhile: the user claims drinks and the server says yes, or someone
 * else's change is pushed. Merged after that, the old answer would show the
 * claimed drinks as unclaimed again, until the next read. A write that is still
 * waiting needs none of this: it goes back on top of any read's answer
 * (`Request.rebaseData`). Nor does a device that has yet to get the session,
 * which has nothing to undo. And one that no longer has it, because the user
 * left or was removed while the read was out, must not get it back.
 *
 * The new read waits for the queue like the first one did (`API.read`), so it
 * comes after everything the user has done by then. One that fails changes
 * nothing, like any other read.
 */
const RepeatOvertakenRead: Middleware = (
  response,
  request,
  isFromSequentialQueue,
) => {
  if (
    request.command !== READ_COMMANDS.OPEN_SHARED_SESSION &&
    request.command !== READ_COMMANDS.OPEN_JOINED_SESSION &&
    request.command !== READ_COMMANDS.OPEN_JOINED_ENTRIES
  ) {
    return response;
  }
  const reads = (readsMade.get(request) ?? 0) + 1;
  readsMade.set(request, reads);
  const updatesAtSend = SessionHistory.getAppliedUpdateCount();
  const wasHeld = isSessionHeld(request);

  return response.then(answer => {
    const isHeld = isSessionHeld(request);
    if (wasHeld && !isHeld) {
      return undefined;
    }
    if (
      reads >= MAX_READS ||
      SessionHistory.getAppliedUpdateCount() === updatesAtSend ||
      !isHeld
    ) {
      return answer;
    }
    Log.info('[RepeatOvertakenRead] An update overtook the read', false, {
      reads,
    });
    return (
      HttpUtils.untilSignOut(SequentialQueue.waitForIdle())
        .then(() =>
          Request.processWithMiddleware(request, isFromSequentialQueue),
        )
        // Saved by the chain it has just been through.
        .then(() => undefined)
    );
  });
};

export default RepeatOvertakenRead;
