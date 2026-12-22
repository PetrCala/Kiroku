import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import type {
  AddEntryOpPayload,
  AddRoundOpPayload,
  SessionOpPayload,
  SessionOpType,
} from '@libs/API/parameters';
import DateUtils from '@libs/DateUtils';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import type {AddEntryOverrides} from '@libs/DrinkingSessionUtils';
import generatePushID from '@libs/generatePushID';
import Log from '@libs/Log';
import {buildEntryPatchOps} from '@libs/SessionOpBuilders';
import type {SessionPatch} from '@libs/SessionOpBuilders';
import {
  canClaimSharedEntry,
  canDeclineSharedEntry,
  canDeleteSharedEntry,
  canEditSharedEntry,
  getRoundTargets,
  isActiveSessionMember,
  isPendingRemoval,
} from '@libs/SharedSessionRights';
import {
  isSessionAdmin,
  isSharedSessionsEnabled,
} from '@libs/SharedSessionUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkKey,
  SessionEntry,
  SessionEntryId,
  SharedSession,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import type {SessionEntryTarget} from '@src/types/onyx/SessionEntries';
import type {SessionOpId} from '@src/types/onyx/SessionOpRejection';
import * as DS from './DrinkingSession';
import type {SharedSessionCopies} from './DrinkingSession';
import {sendSessionOp} from './SessionOps';

/**
 * What members do in a shared session beyond logging their own drinks
 * (Sessions v2 W6b, RFC §5.2, §5.4 and §6): rounds, drinks nobody has claimed,
 * claiming and declining, and the changes to who is in it.
 *
 * Every action is one session op, or one per drink where each stands on its
 * own. The op shows at once, waits in the persisted queue like any other write,
 * and is judged by the server when it gets there. The checks here only keep an
 * op the server is sure to refuse from being sent; one it refuses after all is
 * taken back, and `SESSION_OP_REJECTIONS` says why (`libs/SessionOpRejections`).
 *
 * A shared session is on the device more than once: the whole of it
 * (`sharedSessions_<id>`), and the user's own copies with only their drinks,
 * one in their history and one in the live buffer. An op changes each of them
 * that is there, so the user's units and history move with the tap.
 */

/** A drink to log for other people at the table: what, how many, which serving. */
type SharedDrink = {
  /** The drink type */
  drinkKey: DrinkKey;

  /** How many each person had. One by default. */
  amount?: number;
} & AddEntryOverrides;

/** A round: the same drink for everyone in the session. */
type SharedRound = SharedDrink & {
  /**
   * How many more of it to put on the table for people who haven't joined yet.
   * They go out in the same round, unclaimed. None by default.
   */
  unclaimedCount?: number;

  /**
   * Who the round is for, when it isn't everyone in the session now: undoing
   * the removal of a round gives it back to the people who had it. Anyone who
   * isn't in the session any more is left out.
   */
  targets?: UserID[];
};

/** A round just logged: what the caller needs to offer an undo. */
type LoggedRound = {
  /** The round's id, which its drinks carry as `round_id` */
  roundId: string;

  /** Every drink of the round */
  entryIds: SessionEntryId[];

  /** When it happened (ms) */
  ts: number;
};

/** A drink just logged, like `DrinkingSession.addSessionEntry` returns it. */
type LoggedDrink = {entryId: SessionEntryId; ts: number};

/** What may change in a logged drink. */
type SharedEntryFields = AddEntryOverrides & {
  /** How many drinks it stands for */
  count?: number;

  /** The drink type */
  drinkKey?: DrinkKey;
};

/** The copies of a session this device holds whole, and so can change. */
type HeldCopies = SharedSessionCopies & {shared: SharedSession};

/** A change to one copy of the session: what to merge, and what undoes it. */
type Change = {patch: SessionPatch; undo: SessionPatch};

/** An op, and what it changes on this device. */
type SharedOp = {
  type: SessionOpType;
  payload: SessionOpPayload;

  /** The change to the whole shared session */
  shared?: Change;

  /** The change to one of the user's own copies, given that copy */
  mine?: (copy: DrinkingSession) => Change | undefined;

  /** What the server's yes settles, besides the write's acknowledgement */
  successData?: OnyxUpdate[];
};

/** The entry fields a member may change, as `edit_entry` carries them. */
type EntryUndoFields = Record<string, unknown>;

const {ACTIVE} = CONST.SHARED_SESSION.MEMBER_STATUS;
const {UNCLAIMED_TARGET} = CONST.SHARED_SESSION;

/**
 * The session's copies, for an op that needs the whole shared session: who is
 * in it, whose the drinks are. Without it there is nothing to judge or to show.
 */
function getHeldCopies(
  sessionId: DrinkingSessionId,
  action: string,
): HeldCopies | undefined {
  const copies = isSharedSessionsEnabled()
    ? DS.getSharedSessionCopies(sessionId)
    : undefined;
  if (!copies?.shared) {
    Log.warn('[SharedSessionOps] No shared session to change', {
      sessionId,
      action,
    });
    return undefined;
  }
  return {...copies, shared: copies.shared};
}

function logNotAllowed(sessionId: DrinkingSessionId, action: string): void {
  Log.info('[SharedSessionOps] Not something the user may do', false, {
    sessionId,
    action,
  });
}

/**
 * Send an op with its change to every copy of the session on this device. The
 * same patches go on top of a read that lands while the op is pending
 * (`Request.rebaseData`), and the server's yes stamps the session's write ack
 * like every write to it does.
 */
function sendSharedOp(
  {userID, stored, live}: SharedSessionCopies,
  sessionId: DrinkingSessionId,
  {type, payload, shared, mine, successData = []}: SharedOp,
): void {
  const patches: OnyxUpdate[] = [];
  const undos: OnyxUpdate[] = [];
  const add = (apply: DS.PatchApplier, change: Change | undefined) => {
    if (!change) {
      return;
    }
    patches.push(apply(change.patch));
    undos.push(apply(change.undo));
  };
  add(DS.sharedSessionApplier(sessionId), shared);
  if (mine && stored) {
    add(DS.cachedSessionApplier(userID, sessionId), mine(stored));
  }
  if (mine && live) {
    const change = mine(live);
    add(DS.liveBufferApplier(), change);
    keepLiveCacheFresh(live, change);
  }
  sendSessionOp(
    {sessionId, type, payload},
    {
      optimisticData: patches,
      rebaseData: patches,
      failureData: undos,
      successData: [DS.sessionWriteAckData(sessionId), ...successData],
    },
  );
}

/**
 * Put a change to the user's drinks in the copy the next tap builds on, which
 * is read before Onyx has passed the change around.
 */
function keepLiveCacheFresh(
  live: DrinkingSession,
  change: Change | undefined,
): void {
  const changed = change?.patch.entries as
    | Record<SessionEntryId, SessionEntry | null>
    | undefined;
  if (!changed) {
    return;
  }
  // From the cache and not from `live`: a batch of ops goes one by one.
  const current = DSUtils.getDrinkingSessionData(live.id) ?? live;
  const entries: SessionEntries = {...current.entries};
  Object.entries(changed).forEach(([entryId, entry]) => {
    if (entry) {
      entries[entryId] = {...entries[entryId], ...entry};
    } else {
      delete entries[entryId];
    }
  });
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, {
    ...current,
    entries,
  });
}

/** Whether the user can log a drink in the session now. */
function mayLogDrinks({shared, userID}: HeldCopies): boolean {
  return (
    isActiveSessionMember(shared, userID) && !isPendingRemoval(shared, userID)
  );
}

/** A drink for `target`, as the server will store it. */
function buildEntry(
  {drinkKey, amount = 1, ts, volume_ml: volumeMl, abv}: SharedDrink,
  authorUid: UserID,
  target: SessionEntryTarget,
  now: number,
): SessionEntry {
  return {
    ts: ts ?? now,
    key: drinkKey,
    count: amount,
    source: DS.getEntrySource(),
    author_uid: authorUid,
    target_uid: target,
    created_at: now,
    ...(volumeMl !== undefined && {volume_ml: volumeMl}),
    ...(abv !== undefined && {abv}),
  };
}

/** What logging `entries` changes in a copy of the session that takes them. */
function addedEntries(entries: SessionEntries): Change | undefined {
  const entryIds = Object.keys(entries);
  if (entryIds.length === 0) {
    return undefined;
  }
  return {
    patch: {entries},
    undo: {entries: Object.fromEntries(entryIds.map(id => [id, null]))},
  };
}

/** The part of `entries` that is the user's, which is what their copies hold. */
function pickOwnEntries(entries: SessionEntries, uid: UserID): SessionEntries {
  return Object.fromEntries(
    Object.entries(entries).filter(([, entry]) => entry.target_uid === uid),
  );
}

/**
 * Log one drink for everyone in the session at once, the user included, or for
 * the people in `round.targets`. `undefined` when nothing was logged.
 *
 * The drinks are minted here, one per person this device knows to be in the
 * session. Someone who has left by the time the round arrives gets theirs as an
 * unclaimed one (the server's rule), so the table's total stays right.
 */
function addRound(
  sessionId: DrinkingSessionId,
  round: SharedRound,
): LoggedRound | undefined {
  const copies = getHeldCopies(sessionId, 'addRound');
  if (!copies) {
    return undefined;
  }
  const {userID, shared, live, stored} = copies;
  const {unclaimedCount = 0, targets: chosen, ...drink} = round;
  const {drinkKey, amount = 1} = drink;
  const people = getRoundTargets(shared).filter(
    uid => !chosen || chosen.includes(uid),
  );
  if (
    !mayLogDrinks(copies) ||
    people.length + unclaimedCount <= 0 ||
    // The limit is the user's own, so it holds only for a round they are in.
    (people.includes(userID) &&
      !DS.hasRoomForDrink(live ?? stored, drinkKey, amount))
  ) {
    logNotAllowed(sessionId, 'addRound');
    return undefined;
  }
  const targets: SessionEntryTarget[] = [
    ...people,
    ...Array<SessionEntryTarget>(Math.max(0, unclaimedCount)).fill(
      UNCLAIMED_TARGET,
    ),
  ].slice(0, CONST.SHARED_SESSION.MAX_MEMBERS);

  const now = DateUtils.getServerTime();
  const roundId = generatePushID();
  const entries: SessionEntries = Object.fromEntries(
    targets.map(target => [
      generatePushID(),
      {...buildEntry(drink, userID, target, now), round_id: roundId},
    ]),
  );
  const {
    ts,
    key,
    count,
    source,
    volume_ml: volumeMl,
    abv,
  } = Object.values(entries)[0];
  const payload: AddRoundOpPayload = {
    round_id: roundId,
    ts,
    key,
    count,
    source,
    ...(volumeMl !== undefined && {volume_ml: volumeMl}),
    ...(abv !== undefined && {abv}),
    entries: Object.fromEntries(
      Object.entries(entries).map(([entryId, entry]) => [
        entryId,
        entry.target_uid,
      ]),
    ),
  };
  sendSharedOp(copies, sessionId, {
    type: CONST.SESSION_OP.TYPE.ADD_ROUND,
    payload,
    shared: addedEntries(entries),
    mine: () => addedEntries(pickOwnEntries(entries, userID)),
  });
  return {roundId, entryIds: Object.keys(entries), ts};
}

/**
 * Log one drink for nobody in particular, for someone to claim. `undefined`
 * when nothing was logged. It counts for the table and for nobody's own units.
 */
function addUnclaimedDrink(
  sessionId: DrinkingSessionId,
  drink: SharedDrink,
): LoggedDrink | undefined {
  const copies = getHeldCopies(sessionId, 'addUnclaimedDrink');
  if (!copies) {
    return undefined;
  }
  if (!mayLogDrinks(copies) || (drink.amount ?? 1) <= 0) {
    logNotAllowed(sessionId, 'addUnclaimedDrink');
    return undefined;
  }
  const entryId = generatePushID();
  const entry = buildEntry(
    drink,
    copies.userID,
    UNCLAIMED_TARGET,
    DateUtils.getServerTime(),
  );
  const {ts, key, count, source, volume_ml: volumeMl, abv} = entry;
  const payload: AddEntryOpPayload = {
    entryId,
    ts,
    key,
    count,
    source,
    ...(volumeMl !== undefined && {volume_ml: volumeMl}),
    ...(abv !== undefined && {abv}),
    target_uid: UNCLAIMED_TARGET,
  };
  sendSharedOp(copies, sessionId, {
    type: CONST.SESSION_OP.TYPE.ADD_ENTRY,
    payload,
    shared: addedEntries({[entryId]: entry}),
  });
  return {entryId, ts};
}

/**
 * A drink of the session. One the user logged for themself a moment ago may
 * not be in the shared session yet, only in their own copies.
 */
function findEntry(
  {shared, live, stored}: HeldCopies,
  entryId: SessionEntryId,
): SessionEntry | undefined {
  return (
    shared.entries?.[entryId] ??
    live?.entries?.[entryId] ??
    stored?.entries?.[entryId]
  );
}

/** Take a drink out of one of the user's copies, and how to put it back. */
function withoutEntry(entryId: SessionEntryId) {
  return (copy: DrinkingSession): Change | undefined => {
    const entry = copy.entries?.[entryId];
    return entry
      ? {
          patch: {entries: {[entryId]: null}},
          undo: {entries: {[entryId]: entry}},
        }
      : undefined;
  };
}

/** Hand one of the user's drinks back to the table. */
function declineEntry(
  sessionId: DrinkingSessionId,
  entryId: SessionEntryId,
): void {
  const copies = getHeldCopies(sessionId, 'declineEntry');
  if (!copies) {
    return;
  }
  const entry = findEntry(copies, entryId);
  if (!entry || !canDeclineSharedEntry(copies.shared, entry, copies.userID)) {
    logNotAllowed(sessionId, 'declineEntry');
    return;
  }
  const declined = {
    target_uid: UNCLAIMED_TARGET,
    declined: true,
    edited_at: DateUtils.getServerTime(),
  };
  sendSharedOp(copies, sessionId, {
    type: CONST.SESSION_OP.TYPE.DECLINE_ENTRY,
    payload: {entryId},
    shared: copies.shared.entries?.[entryId]
      ? {
          patch: {entries: {[entryId]: declined}},
          undo: {
            entries: {
              [entryId]: {
                target_uid: entry.target_uid,
                declined: entry.declined ?? null,
                edited_at: entry.edited_at ?? null,
              },
            },
          },
        }
      : {
          patch: {entries: {[entryId]: {...entry, ...declined}}},
          undo: {entries: {[entryId]: null}},
        },
    mine: withoutEntry(entryId),
  });
}

/** Take drinks nobody has claimed yet. Each stands or falls on its own. */
function claimEntries(
  sessionId: DrinkingSessionId,
  entryIds: SessionEntryId[],
): void {
  const copies = getHeldCopies(sessionId, 'claimEntries');
  if (!copies) {
    return;
  }
  const {shared, userID} = copies;
  const now = DateUtils.getServerTime();
  entryIds.forEach(entryId => {
    const entry = shared.entries?.[entryId];
    if (!entry || !canClaimSharedEntry(shared, entry, userID)) {
      logNotAllowed(sessionId, 'claimEntries');
      return;
    }
    const {declined, ...drink} = entry;
    const claimed: SessionEntry = {
      ...drink,
      target_uid: userID,
      edited_at: now,
    };
    sendSharedOp(copies, sessionId, {
      type: CONST.SESSION_OP.TYPE.CLAIM_ENTRY,
      payload: {entryId},
      shared: {
        patch: {
          entries: {
            [entryId]: {target_uid: userID, declined: null, edited_at: now},
          },
        },
        undo: {
          entries: {
            [entryId]: {
              target_uid: entry.target_uid,
              declined: declined ?? null,
              edited_at: entry.edited_at ?? null,
            },
          },
        },
      },
      mine: () => addedEntries({[entryId]: claimed}),
    });
  });
}

/** The same change to a drink in whichever copies hold it. */
function changedEntry(
  copy: {entries?: SessionEntries},
  entryId: SessionEntryId,
  patch: SessionPatch,
  undo: SessionPatch,
): Change | undefined {
  return copy.entries?.[entryId]
    ? {
        patch: {entries: {[entryId]: patch}},
        undo: {entries: {[entryId]: undo}},
      }
    : undefined;
}

/**
 * Take drinks out of the session, whoever they are for: the undo of a round,
 * and the host's own say over what is in it. One op per drink, so one that is
 * refused comes back alone. For a drink of the user's own,
 * `DrinkingSession.removeSessionEntry` does the same.
 */
function removeSharedEntries(
  sessionId: DrinkingSessionId,
  entryIds: SessionEntryId[],
): void {
  const copies = getHeldCopies(sessionId, 'removeSharedEntries');
  if (!copies) {
    return;
  }
  const now = DateUtils.getServerTime();
  entryIds.forEach(entryId => {
    const entry = findEntry(copies, entryId);
    if (!entry || !canDeleteSharedEntry(copies.shared, entry, copies.userID)) {
      logNotAllowed(sessionId, 'removeSharedEntries');
      return;
    }
    const patch = {deleted: true, edited_at: now};
    const undo = {deleted: null, edited_at: entry.edited_at ?? null};
    sendSharedOp(copies, sessionId, {
      type: CONST.SESSION_OP.TYPE.DELETE_ENTRY,
      payload: {entryId},
      shared: changedEntry(copies.shared, entryId, patch, undo),
      mine: copy => changedEntry(copy, entryId, patch, undo),
    });
  });
}

/**
 * Change a drink the user logged for someone else, or one that is theirs. Only
 * the fields named move, and an edit that changes nothing sends nothing.
 */
function editSharedEntry(
  sessionId: DrinkingSessionId,
  entryId: SessionEntryId,
  fields: SharedEntryFields,
): void {
  const copies = getHeldCopies(sessionId, 'editSharedEntry');
  if (!copies) {
    return;
  }
  const entry = findEntry(copies, entryId);
  if (!entry || !canEditSharedEntry(copies.shared, entry, copies.userID)) {
    logNotAllowed(sessionId, 'editSharedEntry');
    return;
  }
  const {drinkKey, ...rest} = fields;
  const before: SessionEntries = {[entryId]: entry};
  const edit = DSUtils.editSessionEntryById(
    {...(copies.live ?? copies.stored ?? copies.shared), entries: before},
    entryId,
    {...rest, key: drinkKey},
    DateUtils.getServerTime(),
  );
  const [op] = buildEntryPatchOps(before, edit);
  if (!op) {
    return;
  }
  // The fields of the edit alone, and not the whole drink: whose it is may
  // change while the edit is on its way.
  const edited = edit[entryId] as Record<string, unknown>;
  const undo: EntryUndoFields = {
    ...(op.undo.entries as Record<string, EntryUndoFields>)[entryId],
    edited_at: entry.edited_at ?? null,
  };
  const patch = Object.fromEntries(
    Object.keys(undo)
      .filter(field => edited[field] !== undefined)
      .map(field => [field, edited[field]]),
  );
  sendSharedOp(copies, sessionId, {
    type: op.type,
    payload: op.payload,
    shared: changedEntry(copies.shared, entryId, patch, undo),
    mine: copy => changedEntry(copy, entryId, patch, undo),
  });
}

/**
 * Mark a member as on their way out, and nothing more (RFC §5.4). They stay in
 * the session until the server says they are out, so a read that lands in
 * between can't bring back half of a member who is gone.
 */
function pendingRemoval(uid: UserID): Change {
  return {
    patch: {members: {[uid]: {pending_removal: true}}},
    undo: {members: {[uid]: {pending_removal: null}}},
  };
}

/** The shared session is no longer the user's to see. */
function forgetSharedSession(sessionId: DrinkingSessionId): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.SET,
    key: `${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`,
    value: null,
  };
}

/**
 * Leave the session. The user's drinks stay in it, and their copy stays in
 * their history.
 *
 * The live screen closes and the live card goes at once, by the mark on the
 * user's own member record. The live buffer empties when the server has
 * confirmed it (`DrinkingSession.clearLiveBufferOfClosedSharedSession`), so
 * drinks still on their way go out first and a refused leave loses nothing.
 */
function leaveSharedSession(sessionId: DrinkingSessionId): void {
  const copies = getHeldCopies(sessionId, 'leaveSharedSession');
  if (!copies) {
    return;
  }
  const {userID, shared, stored} = copies;
  if (!mayLogDrinks(copies) || shared.ongoing === false) {
    logNotAllowed(sessionId, 'leaveSharedSession');
    return;
  }
  sendSharedOp(copies, sessionId, {
    type: CONST.SESSION_OP.TYPE.LEAVE,
    payload: {},
    shared: pendingRemoval(userID),
    successData: [
      forgetSharedSession(sessionId),
      ...(stored
        ? [
            DS.cachedSessionApplier(
              userID,
              sessionId,
            )({
              member_status: CONST.SHARED_SESSION.MEMBER_STATUS.LEFT,
              ongoing: false,
            }),
          ]
        : []),
    ],
  });
}

/** The session, if the user may change who is in it: its admin, while it runs. */
function getManagedCopies(
  sessionId: DrinkingSessionId,
  action: string,
): HeldCopies | undefined {
  const copies = getHeldCopies(sessionId, action);
  if (!copies) {
    return undefined;
  }
  const {shared, userID} = copies;
  if (
    shared.ongoing === false ||
    !isSessionAdmin(shared, userID) ||
    isPendingRemoval(shared, userID)
  ) {
    logNotAllowed(sessionId, action);
    return undefined;
  }
  return copies;
}

/** Take someone out of the session, or take back their invite. Admin only. */
function removeSessionMember(sessionId: DrinkingSessionId, uid: UserID): void {
  const copies = getManagedCopies(sessionId, 'removeSessionMember');
  const member = copies?.shared.members[uid];
  if (!copies || !member || uid === copies.userID || member.pending_removal) {
    return;
  }
  const {INVITED, REMOVED} = CONST.SHARED_SESSION.MEMBER_STATUS;
  if (member.status !== ACTIVE && member.status !== INVITED) {
    return;
  }
  // An invite that is taken back leaves no trace. Someone who was in the
  // session stays on its list as removed: their drinks are still in it.
  const removed =
    member.status === INVITED ? null : {status: REMOVED, pending_removal: null};
  sendSharedOp(copies, sessionId, {
    type: CONST.SESSION_OP.TYPE.REMOVE_MEMBER,
    payload: {uid},
    shared: pendingRemoval(uid),
    successData: [
      DS.sharedSessionApplier(sessionId)({members: {[uid]: removed}}),
    ],
  });
}

/** Make another member the host. Admin only. */
function transferSessionAdmin(sessionId: DrinkingSessionId, uid: UserID): void {
  const copies = getManagedCopies(sessionId, 'transferSessionAdmin');
  if (
    !copies ||
    uid === copies.userID ||
    !isActiveSessionMember(copies.shared, uid) ||
    isPendingRemoval(copies.shared, uid)
  ) {
    return;
  }
  const {ADMIN, MEMBER} = CONST.SESSION.MEMBER_ROLE;
  const {userID} = copies;
  sendSharedOp(copies, sessionId, {
    type: CONST.SESSION_OP.TYPE.TRANSFER_ADMIN,
    payload: {uid},
    shared: {
      patch: {
        admin_uid: uid,
        members: {[userID]: {role: MEMBER}, [uid]: {role: ADMIN}},
      },
      undo: {
        admin_uid: userID,
        members: {[userID]: {role: ADMIN}, [uid]: {role: MEMBER}},
      },
    },
  });
}

/** Let everyone in the session invite people, or only the host. Admin only. */
function setMembersCanInvite(
  sessionId: DrinkingSessionId,
  value: boolean,
): void {
  const copies = getManagedCopies(sessionId, 'setMembersCanInvite');
  // It is on until the admin turns it off (`mayInviteToSession`).
  if (!copies || (copies.shared.members_can_invite !== false) === value) {
    return;
  }
  sendSharedOp(copies, sessionId, {
    type: CONST.SESSION_OP.TYPE.SET_MEMBERS_CAN_INVITE,
    payload: {members_can_invite: value},
    shared: {
      patch: {members_can_invite: value},
      undo: {members_can_invite: copies.shared.members_can_invite ?? null},
    },
  });
}

/**
 * Delete the user's copy of the session for good, with their drinks in it.
 * They leave first if it is still running. Drinks they logged for others stay.
 *
 * `SessionDelete.holdSessionDelete` is the way in from a screen: it gives the
 * user a few seconds to take it back, like for any session, and then calls
 * this.
 */
function deleteSharedSessionCopy(sessionId: DrinkingSessionId): void {
  const copies = isSharedSessionsEnabled()
    ? DS.getSharedSessionCopies(sessionId)
    : undefined;
  if (!copies?.stored && !copies?.live) {
    Log.warn('[SharedSessionOps] No copy of the session to delete', {
      sessionId,
    });
    return;
  }
  const {userID, shared, stored, live} = copies;
  const optimisticData: OnyxUpdate[] = [];
  const failureData: OnyxUpdate[] = [];
  const isLeaving =
    shared?.ongoing !== false && isActiveSessionMember(shared, userID);
  if (isLeaving) {
    const {patch, undo} = pendingRemoval(userID);
    optimisticData.push(DS.sharedSessionApplier(sessionId)(patch));
    failureData.push(DS.sharedSessionApplier(sessionId)(undo));
  }
  const gone = {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[userID]: {[sessionId]: null}},
  } as OnyxUpdate;
  optimisticData.push(gone);
  if (stored) {
    failureData.push(DS.cachedSessionApplier(userID, sessionId)(stored));
  }
  const rebaseData = [...optimisticData];
  if (live && DS.detachLiveBuffer(sessionId)) {
    // In the same batch as the stored copy, so Home never shows one without
    // the other.
    optimisticData.push({
      onyxMethod: Onyx.METHOD.SET,
      key: ONYXKEYS.ONGOING_SESSION_DATA,
      value: null,
    });
    failureData.push({
      onyxMethod: Onyx.METHOD.SET,
      key: ONYXKEYS.ONGOING_SESSION_DATA,
      value: live,
    });
  }
  sendSessionOp(
    {sessionId, type: CONST.SESSION_OP.TYPE.DELETE_COPY},
    {
      optimisticData,
      rebaseData,
      failureData,
      successData: [
        DS.sessionWriteAckData(sessionId),
        forgetSharedSession(sessionId),
        {
          onyxMethod: Onyx.METHOD.SET,
          key: `${ONYXKEYS.COLLECTION.SESSION_LOCATIONS}${sessionId}`,
          value: null,
        },
      ],
    },
  );
}

/** The user has seen why an op was refused. */
function dismissSessionOpRejection(opId: SessionOpId): void {
  Onyx.merge(ONYXKEYS.SESSION_OP_REJECTIONS, {[opId]: null});
}

export {
  addRound,
  addUnclaimedDrink,
  claimEntries,
  declineEntry,
  deleteSharedSessionCopy,
  dismissSessionOpRejection,
  editSharedEntry,
  leaveSharedSession,
  removeSessionMember,
  removeSharedEntries,
  setMembersCanInvite,
  transferSessionAdmin,
};
export type {
  LoggedDrink,
  LoggedRound,
  SharedDrink,
  SharedEntryFields,
  SharedRound,
};
