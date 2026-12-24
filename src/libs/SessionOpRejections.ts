import isEqual from 'lodash/isEqual';
import isPlainObject from 'lodash/isPlainObject';
import Onyx from 'react-native-onyx';
import type {OnyxCollection, OnyxUpdate} from 'react-native-onyx';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  SessionOpRejection,
  SessionOpRejectionList,
  SharedSession,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type OnyxRequest from '@src/types/onyx/Request';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import type {
  SessionLateWindow,
  SessionOpErrorCode,
  SessionOpId,
} from '@src/types/onyx/SessionOpRejection';
import type {SessionOpParams} from './API/parameters';
import {WRITE_COMMANDS} from './API/types';
import DateUtils from './DateUtils';
import {getFirebaseAuth} from './Firebase/FirebaseApp';
import {
  getAddedTargets,
  getOwnLateDrinks,
  isLateDrinkRefusal,
} from './LateDrinks';
import * as LiveSessionCache from './LiveSessionCache';
import type {RequestError} from './Network/SequentialQueue';

/**
 * What a session op the server refuses leaves behind on this device (Sessions
 * v2 RFC §5.3 and §6): the op's change is taken back, and a record of why goes
 * to `SESSION_OP_REJECTIONS`, for the screen to tell the user.
 *
 * The queue calls `prepareRollback` when it drops the op (`API/index`), and
 * only then: an op that never got an answer stays queued and leaves nothing.
 *
 * A solo session's op can be undone as it was written, since nobody else
 * writes to the session. A shared session moves on while the op is on its way,
 * and the usual reason for a refusal is that it did: someone else has the
 * drink, someone else is the host. Their change may be on this device already,
 * and undoing past it would show the user something the server no longer says.
 * So each value goes back only while it is still the one the op put there.
 */

type PlainObject = Record<string, unknown>;

/** What this device holds under the keys a session op writes, and for whom. */
type HeldData = {
  userID: UserID | undefined;
  sharedSessions: OnyxCollection<SharedSession> | undefined;
  liveSession: DrinkingSession | undefined;
  storedSessions: UserDrinkingSessionsList | undefined;
  rejections: SessionOpRejectionList | undefined;

  /**
   * The drinks the server refused to add. It doesn't know them, so it refuses
   * whatever else was done to them as well, and there is no more to say of that.
   * After a restart only the ones on record are known (`getLateDrinkRecord`).
   */
  refusedEntryIds: ReadonlySet<string>;

  /** The drinks the user has claimed in ops that are yet to be sent */
  waitingClaims: ReadonlySet<string>;
};

/**
 * A record nobody has looked at for this long goes when a new one comes, unless
 * it is of a drink still on offer (`LateDrinks`).
 */
const REJECTION_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const RECORDED_STATUSES: ReadonlySet<number> = new Set<
  SessionOpRejection['status']
>([
  CONST.HTTP_STATUS.CONFLICT,
  CONST.HTTP_STATUS.UNPROCESSABLE,
  CONST.HTTP_STATUS.PERMISSION_DENIED,
]);

const ERROR_CODES: ReadonlySet<unknown> = new Set(
  Object.values(CONST.SHARED_SESSION.OP_ERROR_CODE),
);

const refusedEntryIds = new Set<string>();

const held: Omit<HeldData, 'userID' | 'waitingClaims'> = {
  refusedEntryIds,
  sharedSessions: undefined,
  liveSession: undefined,
  storedSessions: undefined,
  rejections: undefined,
};
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope wiring; the request queue rolls back outside React, with no context to hang a useOnyx on
Onyx.connect({
  key: ONYXKEYS.COLLECTION.SHARED_SESSION,
  waitForCollectionCallback: true,
  callback: value => {
    held.sharedSessions = value ?? undefined;
  },
});
// eslint-disable-next-line rulesdir/no-onyx-connect -- same as above
Onyx.connect({
  key: ONYXKEYS.ONGOING_SESSION_DATA,
  callback: value => {
    held.liveSession = value ?? undefined;
  },
});
// eslint-disable-next-line rulesdir/no-onyx-connect -- same as above
Onyx.connect({
  key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
  callback: value => {
    held.storedSessions = value ?? undefined;
  },
});
// eslint-disable-next-line rulesdir/no-onyx-connect -- same as above
Onyx.connect({
  key: ONYXKEYS.SESSION_OP_REJECTIONS,
  callback: value => {
    held.rejections = value ?? undefined;
  },
});

function isObject(value: unknown): value is PlainObject {
  return isPlainObject(value);
}

/**
 * The part of `undo` that takes back what the op itself did and nothing else.
 *
 * @param undo What would undo the op, from its failure data
 * @param current What the device holds there now
 * @param written What the op wrote there: one value, or one per op when the
 *   queue folded an edit into the op before it
 * @returns what to merge, or `undefined` when nothing of the op's is left
 */
function getRemainingUndo(
  undo: unknown,
  current: unknown,
  written: unknown[],
): unknown {
  // The op's data doesn't say what it wrote here, so there is nothing to
  // compare with.
  if (written.length === 0) {
    return undo;
  }
  const writtenObjects = written.filter(isObject);
  if (writtenObjects.length === 0) {
    // Onyx has no `null` inside a value: a `null` that was merged is a key
    // that isn't there.
    return written.some(value => isEqual(value ?? null, current ?? null))
      ? undo
      : undefined;
  }
  // The op put the whole thing there, a new drink: all of it goes.
  if (undo === null) {
    return null;
  }
  // What the op changed is gone altogether, and a merge would bring back a
  // fragment of it.
  if (!isObject(undo) || !isObject(current)) {
    return undefined;
  }
  const remaining: PlainObject = {};
  for (const [key, value] of Object.entries(undo)) {
    const part = getRemainingUndo(
      value,
      current[key],
      writtenObjects.filter(object => key in object).map(object => object[key]),
    );
    if (part !== undefined) {
      remaining[key] = part;
    }
  }
  return Object.keys(remaining).length > 0 ? remaining : undefined;
}

/** What the op wrote under `key`, as its rebase data repeats it. */
function getWrittenValues(request: OnyxRequest, key: string): unknown[] {
  return (request.rebaseData ?? [])
    .filter(update => update.key === key)
    .map(update => update.value);
}

/**
 * The undo of a claim, put right for a drink that went to someone else: the
 * refusal names them (`claimed_by`), or their claim is on this device already
 * and whose drink it is isn't undone. Either way it isn't a declined drink any
 * more, as it was before. A claim takes that mark off, and a mark that is gone
 * doesn't say who took it off.
 */
function withWinner(entry: unknown, claimedBy: string | undefined): unknown {
  if (!isObject(entry)) {
    return entry;
  }
  const isUndoingTarget = 'target_uid' in entry;
  if (isUndoingTarget && !claimedBy) {
    return entry;
  }
  const {declined, ...rest} = entry;
  return isUndoingTarget ? {...rest, target_uid: claimedBy} : rest;
}

/**
 * The undo of a shared session, with what the refusal itself says put right:
 * a claim that came too late (`withWinner`), and a handover from someone who
 * isn't the host any more, which must not make them look like one again.
 */
function withRefusalFacts(
  undo: PlainObject,
  op: SessionOpParams,
  rejection: Pick<SessionOpRejection, 'code' | 'claimed_by'>,
): PlainObject {
  if (op.type === CONST.SESSION_OP.TYPE.CLAIM_ENTRY && isObject(undo.entries)) {
    const entries = Object.fromEntries(
      Object.entries(undo.entries).map(([entryId, entry]) => [
        entryId,
        withWinner(entry, rejection.claimed_by),
      ]),
    );
    return {...undo, entries};
  }
  if (
    op.type === CONST.SESSION_OP.TYPE.TRANSFER_ADMIN &&
    !('admin_uid' in undo) &&
    isObject(undo.members)
  ) {
    const members = Object.fromEntries(
      Object.entries(undo.members).filter(
        ([, member]) =>
          !isObject(member) || member.role !== CONST.SESSION.MEMBER_ROLE.ADMIN,
      ),
    );
    return {...undo, members};
  }
  return undo;
}

/**
 * The undo of a session, or of a copy of it, when the refusal says the drink
 * is deleted. A deletion wins over any other change (RFC §6), so each copy the
 * op had changed ends up with the drink deleted, whether or not this device has
 * heard of the deletion otherwise.
 */
function withDeletion(
  undo: unknown,
  session: {entries?: SessionEntries} | undefined,
  op: SessionOpParams,
  code: SessionOpErrorCode | undefined,
): unknown {
  const entryId = op.payload.entryId;
  if (
    code !== CONST.SHARED_SESSION.OP_ERROR_CODE.ENTRY_DELETED ||
    typeof entryId !== 'string'
  ) {
    return undo;
  }
  const base = isObject(undo) ? undo : {};
  const entries = isObject(base.entries) ? base.entries : {};
  const entryUndo = entries[entryId];
  if (entryUndo === null || (!entryUndo && !session?.entries?.[entryId])) {
    return undo;
  }
  return {
    ...base,
    entries: {
      ...entries,
      [entryId]: {...(isObject(entryUndo) && entryUndo), deleted: true},
    },
  };
}

/** The rollback of one update of a refused op, as the device stands now. */
function getUndoUpdates(
  update: OnyxUpdate,
  request: OnyxRequest,
  op: SessionOpParams,
  rejection: Pick<SessionOpRejection, 'code' | 'claimed_by'>,
  data: HeldData,
): OnyxUpdate[] {
  const key: string = update.key;
  const written = getWrittenValues(request, key);

  if (key === `${ONYXKEYS.COLLECTION.SHARED_SESSION}${op.sessionId}`) {
    const shared = data.sharedSessions?.[key];
    if (!shared) {
      // The user is out of the session, and this device holds it no more.
      return [];
    }
    if (!shared.members) {
      // The session went while the op was pending, and what is left is the
      // op's own data, put back on top of nothing.
      return [
        {onyxMethod: Onyx.METHOD.SET, key: update.key, value: null},
      ] as OnyxUpdate[];
    }
    const undo = withDeletion(
      getRemainingUndo(update.value, shared, written),
      shared,
      op,
      rejection.code,
    );
    return isObject(undo)
      ? ([
          {...update, value: withRefusalFacts(undo, op, rejection)},
        ] as OnyxUpdate[])
      : [];
  }

  if (key === ONYXKEYS.ONGOING_SESSION_DATA) {
    const live = data.liveSession;
    // The buffer moved on: it holds another session, or none.
    if (update.onyxMethod === Onyx.METHOD.SET) {
      return live ? [] : [update];
    }
    if (!live || (live.id && live.id !== op.sessionId)) {
      return [];
    }
    const undo = withDeletion(
      getRemainingUndo(update.value, live, written),
      live,
      op,
      rejection.code,
    );
    return undo === undefined
      ? []
      : ([{...update, value: undo}] as OnyxUpdate[]);
  }

  if (key === ONYXKEYS.CACHED_DRINKING_SESSIONS) {
    const undo = getRemainingUndo(
      update.value,
      data.storedSessions ?? {},
      written,
    );
    const value = Object.fromEntries(
      Object.keys(isObject(update.value) ? update.value : {}).flatMap(uid => {
        const sessions = isObject(undo) ? undo[uid] : undefined;
        const session = withDeletion(
          isObject(sessions) ? sessions[op.sessionId] : undefined,
          data.storedSessions?.[uid]?.[op.sessionId],
          op,
          rejection.code,
        );
        return session === undefined ? [] : [[uid, {[op.sessionId]: session}]];
      }),
    );
    return Object.keys(value).length > 0
      ? ([{...update, value}] as OnyxUpdate[])
      : [];
  }

  return [update];
}

function getLateWindow(value: unknown): SessionLateWindow | undefined {
  return isObject(value) &&
    typeof value.start === 'number' &&
    typeof value.end === 'number'
    ? {start: value.start, end: value.end}
    : undefined;
}

/**
 * The record of a refusal, or `undefined` for one that isn't about the session
 * as it stands: a malformed op (400) says nothing the user could act on.
 */
function buildRejection(
  op: SessionOpParams,
  error: RequestError,
  at: number,
): SessionOpRejection | undefined {
  const status = Number(error.status);
  if (!RECORDED_STATUSES.has(status)) {
    return undefined;
  }
  const {code, message, claimed_by: claimedBy, window} = error.data ?? {};
  const rejection: SessionOpRejection = {
    sessionId: op.sessionId,
    type: op.type,
    status: status as SessionOpRejection['status'],
    message: typeof message === 'string' ? message : (error.message ?? ''),
    payload: op.payload,
    at,
  };
  if (ERROR_CODES.has(code)) {
    rejection.code = code as SessionOpErrorCode;
  }
  if (typeof claimedBy === 'string') {
    rejection.claimed_by = claimedBy;
  }
  const lateWindow = getLateWindow(window);
  if (lateWindow) {
    rejection.window = lateWindow;
  }
  return rejection;
}

/** The update that records a refusal and forgets the ones long past. */
function getRejectionUpdate(
  opId: string,
  rejection: SessionOpRejection,
  rejections: SessionOpRejectionList | undefined,
): OnyxUpdate {
  const value: Record<string, SessionOpRejection | null> = {};
  Object.entries(rejections ?? {}).forEach(([id, old]) => {
    // The only copy of a drink the user hasn't decided about never expires.
    if (
      rejection.at - old.at > REJECTION_MAX_AGE_MS &&
      !isLateDrinkRefusal(old)
    ) {
      value[id] = null;
    }
  });
  value[opId] = rejection;
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.SESSION_OP_REJECTIONS,
    value,
  };
}

/**
 * The op's session as this device has it: the shared one, the user's stored
 * copy, and the live one. What the user does to their own drinks goes to the
 * live copy, and once they have ended the session, to the stored one.
 */
function getHeldEntries(
  {sessionId}: SessionOpParams,
  {userID, sharedSessions, storedSessions, liveSession}: HeldData,
): Array<SessionEntries | undefined> {
  return [
    sharedSessions?.[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`]
      ?.entries,
    userID ? storedSessions?.[userID]?.[sessionId]?.entries : undefined,
    liveSession?.id === sessionId ? liveSession.entries : undefined,
  ];
}

/**
 * Whether the drinks a refused op was to add have all been taken out again
 * here since. The user undid them while the op waited, so its refusal is
 * nothing to tell them about. Only this device can have done that: the server
 * never had the drinks.
 */
function isAlreadyUndone(op: SessionOpParams, data: HeldData): boolean {
  const entryIds = Object.keys(getAddedTargets(op));
  return (
    entryIds.length > 0 &&
    entryIds.every(entryId =>
      getHeldEntries(op, data).some(entries => entries?.[entryId]?.deleted),
    )
  );
}

/** The refusal on record that holds the op's drink as a late one, if any. */
function getLateDrinkRecord(
  {sessionId, payload}: SessionOpParams,
  rejections: SessionOpRejectionList | undefined,
): [SessionOpId, SessionOpRejection] | undefined {
  return Object.entries(rejections ?? {}).find(
    ([, rejection]) =>
      rejection.sessionId === sessionId &&
      String(payload.entryId) in (rejection.late_drinks ?? {}),
  );
}

/**
 * Take a drink the user removed or handed on out of the late drinks on record.
 * Usually it never got there (`getOwnLateDrinks`), but the copy that said so
 * can be gone by then, and the op itself is the last to know. One they took
 * back after handing it on stays: the claim that did it is still to be sent.
 */
function getLateDrinkRemoval(
  op: SessionOpParams,
  {rejections, waitingClaims}: HeldData,
): OnyxUpdate[] {
  const {DELETE_ENTRY, DECLINE_ENTRY} = CONST.SESSION_OP.TYPE;
  const entryId = String(op.payload.entryId);
  const [opId, record] = getLateDrinkRecord(op, rejections) ?? [];
  const isGivenUp =
    op.type === DELETE_ENTRY ||
    (op.type === DECLINE_ENTRY && !waitingClaims.has(entryId));
  if (!opId || !record || !isGivenUp) {
    return [];
  }
  const isLast = Object.keys(record.late_drinks ?? {}).length === 1;
  return [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.SESSION_OP_REJECTIONS,
      value: {[opId]: isLast ? null : {late_drinks: {[entryId]: null}}},
    },
  ];
}

/** The drinks claimed by the ops behind the one that is being answered. */
function getWaitingClaims(): ReadonlySet<string> {
  return new Set(
    PersistedRequests.getAll().flatMap(({command, data}) => {
      const op = data as SessionOpParams | undefined;
      return command === WRITE_COMMANDS.SESSION_OP &&
        op?.type === CONST.SESSION_OP.TYPE.CLAIM_ENTRY
        ? [String(op.payload.entryId)]
        : [];
    }),
  );
}

/** What a refusal does on this device, given what it holds and the time. */
function buildRollbackUpdates(
  request: OnyxRequest,
  error: RequestError,
  data: HeldData,
  now: number,
): OnyxUpdate[] {
  const failureData = request.failureData ?? [];
  const op = request.data as SessionOpParams | undefined;
  if (!op?.opId || !op.sessionId) {
    return failureData;
  }
  const rejection = buildRejection(op, error, now);
  const {NOT_TARGET, NO_ENTRY, OUTSIDE_WINDOW} =
    CONST.SHARED_SESSION.OP_ERROR_CODE;
  // The server doesn't have the drink the user took out, usually because it
  // refused the drink itself just before. It is gone, as they wanted.
  const isDeletionMoot =
    op.type === CONST.SESSION_OP.TYPE.DELETE_ENTRY &&
    rejection?.code === NO_ENTRY;
  // A drink the user handed back isn't theirs, says the server. So it is not
  // to be put back: whose it is comes with the session's own updates.
  const isUndoWrong =
    isDeletionMoot ||
    (op.type === CONST.SESSION_OP.TYPE.DECLINE_ENTRY &&
      rejection?.code === NOT_TARGET);
  const undo = isUndoWrong
    ? []
    : failureData.flatMap(update =>
        getUndoUpdates(update, request, op, rejection ?? {}, data),
      );
  if (!rejection || isAlreadyUndone(op, data)) {
    return undo;
  }
  if (
    isDeletionMoot ||
    (rejection.code === NO_ENTRY &&
      (data.refusedEntryIds.has(String(op.payload.entryId)) ||
        !!getLateDrinkRecord(op, data.rejections)))
  ) {
    return [...undo, ...getLateDrinkRemoval(op, data)];
  }
  if (rejection.code === OUTSIDE_WINDOW) {
    const drinks = getOwnLateDrinks(op, data.userID, getHeldEntries(op, data));
    if (Object.keys(drinks).length > 0) {
      rejection.late_drinks = drinks;
    }
  }
  return [...undo, getRejectionUpdate(op.opId, rejection, data.rejections)];
}

/**
 * Take a refused op back in the cached live session too. The cache doesn't
 * hear of it otherwise (`LiveSessionCache`), and an edit or a removal of a
 * drink that is back on screen would find nothing to change. It is worked out
 * against the cache itself, which can be a tap ahead of what Onyx has passed
 * around.
 */
function rollBackLiveCache(
  request: OnyxRequest,
  error: RequestError,
  data: HeldData,
  now: number,
): void {
  const liveSession = LiveSessionCache.get();
  if (!liveSession?.id) {
    return;
  }
  const {id} = liveSession;
  buildRollbackUpdates(request, error, {...data, liveSession}, now).forEach(
    ({key, onyxMethod, value}) => {
      if (
        key === ONYXKEYS.ONGOING_SESSION_DATA &&
        onyxMethod === Onyx.METHOD.MERGE &&
        isObject(value)
      ) {
        LiveSessionCache.patch(id, value);
      }
    },
  );
}

/**
 * Get a refused write ready to be taken back: the updates that do it and, for a
 * session op, record why, with the cached live session already brought in line.
 * For the queue to call once, right before it applies the updates. Every other
 * write is rolled back through its failure data as it stands.
 */
function prepareRollback(
  request: OnyxRequest,
  error: RequestError,
): OnyxUpdate[] {
  if (request.command !== WRITE_COMMANDS.SESSION_OP) {
    return request.failureData ?? [];
  }
  const now = DateUtils.getServerTime();
  const data: HeldData = {
    ...held,
    userID: getFirebaseAuth().currentUser?.uid,
    waitingClaims: getWaitingClaims(),
  };
  rollBackLiveCache(request, error, data, now);
  const updates = buildRollbackUpdates(request, error, data, now);
  Object.keys(getAddedTargets(request.data ?? {})).forEach(entryId =>
    refusedEntryIds.add(entryId),
  );
  return updates;
}

export {buildRollbackUpdates, getRemainingUndo, prepareRollback};
export type {HeldData};
