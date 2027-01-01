import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSessionId,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type Request from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';
import {READ_COMMANDS} from './API/types';
import {getFirebaseAuth} from './Firebase/FirebaseApp';
import * as SessionWindow from './SessionWindow';

/**
 * Taking a session out of somebody else's sessions once the server no longer
 * gives it to this user: its owner has deleted it, or made it private.
 *
 * Nothing tells this device about either. The server sends a delete, and a
 * change of who may see a session, to the owner's own devices only. A read
 * leaves a private session out without naming it (kiroku-api,
 * `withoutPrivateSessions`). And every read is merged into the person's map
 * (`cachedDrinkingSessions[uid]`), which adds and replaces and takes nothing
 * out. So the copy stayed, on their calendar and in their day overview. It
 * went only when the user opened that one session (the server refuses that
 * read and says to drop it), when the server refused the whole person, or at
 * sign-out.
 *
 * The calendar's window read can tell that a session is gone. It asks for
 * every session started at `from` or later (`useDrinkingSessionsFetch`), and
 * the server answers with all of those this user may see, however many. So a
 * session the map holds in that range and the answer doesn't carry is gone,
 * and it's taken out in the batch of the answer.
 *
 * What stays, whatever the answer says:
 *
 * - The signed-in user's own sessions. Their map holds what the server hasn't
 *   heard of yet, and their own writes keep it right.
 * - Everything, on any other answer: one that didn't come or failed, a refusal
 *   (which drops the whole map itself) and a page of their history. Nor does a
 *   read take anything out that doesn't say when it was made
 *   (`sessionAnswersAtRead`).
 * - A session whose start the device doesn't know. It can't be placed.
 * - A session that another answer brought while the read was in flight. The
 *   server may have answered the read before that session was there.
 * - A session that something still waiting says anything about: a write in the
 *   request queue, or an answer that isn't applied yet.
 * - A session older than the window. The device can hold those from an earlier
 *   visit that went further back, and a friend's enlarged calendar shows them
 *   (`deriveDownToOldestSession`). One of them that's gone stays until a
 *   window reaches its month.
 *
 * Only that person's copy goes. Sessions that people joined have the same id
 * in each of their maps, and the others aren't this answer's to judge.
 */

/** What a merge into `CACHED_DRINKING_SESSIONS` holds. `null` removes. */
type SessionsPatch = Record<UserID, Record<DrinkingSessionId, unknown> | null>;

let sessionsByUser: UserDrinkingSessionsList = {};
Onyx.connectWithoutView({
  key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
  callback: value => {
    sessionsByUser = value ?? {};
  },
});

// How many answers with somebody else's sessions this run has applied, and for
// each session the count at the answer that brought it last. That tells a
// session that came while a read was in flight from one that was there before.
let answersApplied = 0;
const broughtAt = new Map<string, number>();

/**
 * How many answers with somebody else's sessions this run has applied. The
 * read of a friend's window is stamped with it (`sessionAnswersAtRead`).
 */
function getAnswersApplied(): number {
  return answersApplied;
}

/** What `update` merges into sessions. `undefined` if it does anything else. */
function getSessionsPatch(update: OnyxUpdate): SessionsPatch | undefined {
  return update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS &&
    update.onyxMethod === Onyx.METHOD.MERGE &&
    !!update.value &&
    typeof update.value === 'object'
    ? (update.value as SessionsPatch)
    : undefined;
}

/**
 * Whether `update` says anything about the session: changes it, removes it, or
 * writes the person's sessions or everybody's at once.
 */
function namesSession(
  update: OnyxUpdate,
  userID: UserID,
  sessionId: DrinkingSessionId,
): boolean {
  if (update.key !== ONYXKEYS.CACHED_DRINKING_SESSIONS) {
    return false;
  }
  const patch = getSessionsPatch(update);
  if (!patch) {
    return true;
  }
  const sessions = patch[userID];
  return sessions === null || sessions?.[sessionId] !== undefined;
}

/**
 * The ids of the sessions an answer carries for a person. `undefined` unless
 * the answer went through and all it says of their sessions is which ones they
 * have: not for a refusal, which sets the person to `null`.
 */
function getCarriedSessionIDs(
  response: Response,
  userID: UserID,
): Set<DrinkingSessionId> | undefined {
  if (response.jsonCode !== 200) {
    return undefined;
  }
  // `undefined` where an update leaves the person alone, `null` where it does
  // anything to them but merge sessions.
  const carried = (response.onyxData ?? [])
    .filter(update => update.key === ONYXKEYS.CACHED_DRINKING_SESSIONS)
    .map(update => {
      const patch = getSessionsPatch(update);
      return patch ? patch[userID] : null;
    })
    .filter(sessions => sessions !== undefined);
  if (
    carried.length === 0 ||
    carried.some(sessions => !sessions || typeof sessions !== 'object')
  ) {
    return undefined;
  }
  return new Set(carried.flatMap(sessions => Object.keys(sessions ?? {})));
}

/**
 * A read's `onyxData` with a `null` in front for every session of somebody
 * else that the answer shows is gone (see the header). The same `onyxData`
 * when there's none.
 *
 * To be called as the answer is applied: it goes by what the map holds then,
 * and it takes note of the sessions the answer brings.
 *
 * @param isOnItsWay Whether something that waits to be applied names the session
 */
function withoutGoneSessions(
  request: Request,
  response: Response,
  onyxData: OnyxUpdate[],
  isOnItsWay: (userID: UserID, sessionId: DrinkingSessionId) => boolean,
): OnyxUpdate[] {
  const reach = SessionWindow.getReadReach(request, response);
  // Whoever the request was sent as. Not known means nothing is taken out.
  const ownID = getFirebaseAuth()?.currentUser?.uid;
  if (!reach || !ownID || reach.userID === ownID) {
    return onyxData;
  }
  const {userID, from, before} = reach;
  const carried = getCarriedSessionIDs(response, userID);
  if (!carried) {
    return onyxData;
  }

  const madeAt: unknown = request.data?.sessionAnswersAtRead;
  const isWholeWindow =
    request.command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS &&
    typeof madeAt === 'number';
  const gone = isWholeWindow
    ? Object.entries(sessionsByUser[userID] ?? {})
        .filter(([sessionId, session]) => {
          const startTime: unknown = session?.start_time;
          return (
            !carried.has(sessionId) &&
            typeof startTime === 'number' &&
            startTime >= from &&
            (before === undefined || startTime < before) &&
            (broughtAt.get(`${userID}/${sessionId}`) ?? 0) <= madeAt &&
            !isOnItsWay(userID, sessionId)
          );
        })
        .map(([sessionId]) => sessionId)
    : [];

  answersApplied += 1;
  carried.forEach(sessionId =>
    broughtAt.set(`${userID}/${sessionId}`, answersApplied),
  );

  if (gone.length === 0) {
    return onyxData;
  }
  return [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {
        [userID]: Object.fromEntries(gone.map(sessionId => [sessionId, null])),
      },
    },
    ...onyxData,
  ];
}

export {getAnswersApplied, namesSession, withoutGoneSessions};
