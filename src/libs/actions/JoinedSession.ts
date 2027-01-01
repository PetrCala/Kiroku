import Onyx from 'react-native-onyx';
import type {OnyxCollection} from 'react-native-onyx';
import * as API from '@libs/API';
import type {JoiningSessionParams} from '@libs/API/parameters';
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import DateUtils from '@libs/DateUtils';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import HttpsError from '@libs/Errors/HttpsError';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import generatePushID from '@libs/generatePushID';
import {readOnce} from '@libs/JoinedEntriesReads';
import {
  getOtherJoinedPeople,
  isJoinedSessionsEnabled,
} from '@libs/JoinedSessionUtils';
import type {RoundPerson} from '@libs/JoinedSessionUtils';
import * as LiveSessionCache from '@libs/LiveSessionCache';
import Log from '@libs/Log';
import * as NetworkStore from '@libs/Network/NetworkStore';
import omitHeldSession from '@libs/omitHeldSession';
import withOpenedFrom from '@libs/withOpenedFrom';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  HeldSessionDelete,
  JoinedSession,
  JoinedSessionId,
  JoinedSessionPreview,
  JoinedSessionStart,
  Response,
  SessionInviteOutcome,
  SessionOpenedFrom,
  SharedSessionPreview,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import * as DS from './DrinkingSession';
import * as DrinkRemoval from './DrinkRemoval';
import {getSharedSessionErrorKind} from './SharedSession';
import * as SharedSessionJoin from './SharedSessionJoin';

/**
 * Joined sessions (docs/joined-sessions.md), backed by kiroku-api
 * `/v1/joined-sessions/*`: making a link between the user's own session and
 * other people's, getting into one and out of it, and reading it. Rounds are in
 * `JoinedRounds`.
 *
 * Like `SharedSession`, these are live server calls whose outcome the screen
 * waits on, never the persisted write queue. What they change comes back in the
 * answer's `onyxData` and is in Onyx once they resolve.
 *
 * Unlike there, nothing here rejects: every call resolves with a result the
 * screen switches on by its `kind`. With joined sessions off nothing is sent
 * and the result is `unable`.
 */

/** Why a call did nothing, as far as the screens care. */
type JoinedSessionFailure =
  /**
   * 409 `leave_joined_required`: the user's session is in another link, with
   * somebody else in it. Ask, then call again with `leaveCurrent`.
   */
  | {
      kind: 'leave_joined_required';

      /** The link they're in */
      currentJoinedID?: JoinedSessionId;

      /** Who else is in it, as far as this device knows */
      people: RoundPerson[];
    }
  | {
      kind:
        /** 409: the user's session is a shared one, which can't be linked. */
        | 'own_session_shared'
        /** 422: over a day away from everybody else's session. */
        | 'too_far_apart'
        /** 409: the session is over, and a code needs a live one. */
        | 'session_ended'
        /** 422: somebody is still out, so there's no past evening to add yet. */
        | 'joined_still_live'
        /** 409: no room for one more. */
        | 'full'
        /** 404: a dead code, an invite that expired, a link they aren't in. */
        | 'not_found'
        /** 403, one neutral word: a block either way, a ban, or switched off. */
        | 'unable'
        /** The user's own drinks are still on their way to the server. */
        | 'still_saving'
        /** 429: too many tries. */
        | 'rate_limited'
        /** No answer at all: no connection, or the request never got through. */
        | 'offline'
        /** Anything else (a server error, an answer without what was expected). */
        | 'unknown';
    };

/** What a call came to: `ok` with what it gives, or why it did nothing. */
type JoinedSessionResult<TValue = Record<never, never>> =
  ({kind: 'ok'} & TValue) | JoinedSessionFailure;

/** What the code screen shows. */
type JoinedSessionCode = {
  /** The link the session is in */
  joinedID: JoinedSessionId;

  /** The code to join it with */
  code: string;
};

/** What became of an invite call. */
type JoinedSessionInvites = {
  /** The link the friends were invited to */
  joinedID: JoinedSessionId;

  /** What happened to each of them */
  invites: Record<UserID, SessionInviteOutcome>;
};

/** Where a join landed the user. */
type JoinedSessionJoin = {
  /** The link */
  joinedID: JoinedSessionId;

  /** The user's own session that is in it now */
  sessionId: DrinkingSessionId;

  /** Whether that session is the live one on this device: open its screen */
  isLive: boolean;

  /**
   * The session made for an evening that is over: hand it to
   * `DrinkingSession.navigateToEditSessionScreen`. Only when one was made, and
   * it has got here.
   */
  sessionToEdit?: DrinkingSession;
};

/** Who is out behind a code, whichever kind it's of. */
type JoinCodePreview =
  | {type: 'joined'; preview: JoinedSessionPreview}
  | {type: 'shared'; preview: SharedSessionPreview};

/** An evening that is over, to make a session of. */
type PastEvening = Pick<JoinedSessionStart, 'start_time' | 'timezone'> & {
  /** When it ended (ms). Its start when that isn't known. */
  end_time?: number;
};

/** What accepting an invite puts in the link. */
type InviteAcceptance = {
  /** One of the user's sessions, live or not. Needs no other session made. */
  sessionId?: DrinkingSessionId;

  /**
   * An evening they have no session of: one is made for it. Only once nobody
   * in the link is out any more.
   */
  evening?: PastEvening;

  /** They agreed to leave the link their session is in now. */
  leaveCurrent?: boolean;
};

let joinedSessions: OnyxCollection<JoinedSession> | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.COLLECTION.JOINED_SESSION,
  waitForCollectionCallback: true,
  callback: value => {
    joinedSessions = value ?? undefined;
  },
});

let sessionsByUser: UserDrinkingSessionsList | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
  callback: value => {
    sessionsByUser = value ?? undefined;
  },
});

let heldDelete: HeldSessionDelete | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.HELD_SESSION_DELETE,
  callback: value => {
    heldDelete = value ?? undefined;
  },
});

const {ERROR_CODE} = CONST.JOINED_SESSION;

/**
 * What a failed request says, to anybody who reads its error: also for sharing a
 * session that is in a link, which the shared routes refuse with the same code.
 */
function getJoinedSessionFailure(error: unknown): JoinedSessionFailure {
  const kind = getSharedSessionErrorKind(error);
  const code = error instanceof HttpsError ? error.data?.code : undefined;
  switch (code) {
    case ERROR_CODE.LEAVE_JOINED_REQUIRED: {
      const current =
        error instanceof HttpsError ? error.data?.current_joined_id : undefined;
      return typeof current === 'string'
        ? {
            kind: 'leave_joined_required',
            currentJoinedID: current,
            people: getOtherPeople(current),
          }
        : {kind: 'leave_joined_required', people: []};
    }
    case ERROR_CODE.OWN_SESSION_SHARED:
    case ERROR_CODE.TOO_FAR_APART:
    case ERROR_CODE.SESSION_ENDED:
    case ERROR_CODE.JOINED_STILL_LIVE:
      return {kind: code};
    case ERROR_CODE.OWN_SESSION_REQUIRED:
      return {kind: 'unknown'};
    default:
  }
  switch (kind) {
    // The one 409 without a code.
    case 'conflict':
      return {kind: 'full'};
    case 'permission':
      return {kind: 'unable'};
    case 'not_found':
    case 'unable':
    case 'rate_limited':
    case 'offline':
      return {kind};
    // The second is told apart by its code above, with who they'd leave.
    case 'leave_current_required':
    case 'leave_joined_required':
    case 'needs_friendship':
    case 'unprocessable':
    case 'unknown':
    default:
      return {kind: 'unknown'};
  }
}

/** Everybody but the user in a link this device holds. */
function getOtherPeople(joinedID: JoinedSessionId): RoundPerson[] {
  return getOtherJoinedPeople(
    joinedSessions?.[`${ONYXKEYS.COLLECTION.JOINED_SESSION}${joinedID}`],
    getFirebaseAuth().currentUser?.uid,
  );
}

/** Do what `call` does and say what came of it. Only while the flag is on. */
async function run<TValue>(
  name: string,
  call: () => Promise<JoinedSessionResult<TValue>>,
): Promise<JoinedSessionResult<TValue>> {
  if (!isJoinedSessionsEnabled()) {
    Log.info('[JoinedSession] Not sent, joined sessions are off', false, {
      name,
    });
    return {kind: 'unable'};
  }
  try {
    return await call();
  } catch (error) {
    const failure = getJoinedSessionFailure(error);
    Log.info('[JoinedSession] Refused', false, {name, kind: failure.kind});
    return failure;
  }
}

/**
 * Get the user's writes to their session to the server, before a request that
 * needs it there as it is here: a session started a moment ago offline isn't
 * known yet, and a drink in the queue is part of the evening. `undefined` when
 * everything is there.
 */
async function settle(
  sessionId: DrinkingSessionId,
): Promise<JoinedSessionFailure | undefined> {
  if (NetworkStore.isOffline()) {
    return {kind: 'offline'};
  }
  DrinkRemoval.sendHeldDrinkRemoval();
  return (await SharedSessionJoin.settleOwnSessionWrites(sessionId))
    ? undefined
    : {kind: 'still_saving'};
}

function toCode(
  response: Response | void,
): JoinedSessionResult<JoinedSessionCode> {
  return response?.joinedId && response.joinCode
    ? {kind: 'ok', joinedID: response.joinedId, code: response.joinCode}
    : {kind: 'unknown'};
}

/**
 * The code to join the user's live session with. The first time this makes the
 * link, with the user alone in it. Their session doesn't change.
 */
function getJoinedSessionCode(
  sessionId: DrinkingSessionId,
): Promise<JoinedSessionResult<JoinedSessionCode>> {
  return run('getJoinedSessionCode', async () => {
    const failure = await settle(sessionId);
    if (failure) {
      return failure;
    }
    return toCode(
      // eslint-disable-next-line rulesdir/no-api-side-effects-method
      await API.makeRequestWithSideEffects(
        SIDE_EFFECT_REQUEST_COMMANDS.GET_JOINED_SESSION_CODE,
        {sessionId},
      ),
    );
  });
}

/** Replace the code. The old one, its link and its QR code stop working. */
function resetJoinedSessionCode(
  sessionId: DrinkingSessionId,
): Promise<JoinedSessionResult<JoinedSessionCode>> {
  return run('resetJoinedSessionCode', async () =>
    toCode(
      // eslint-disable-next-line rulesdir/no-api-side-effects-method
      await API.makeRequestWithSideEffects(
        SIDE_EFFECT_REQUEST_COMMANDS.RESET_JOINED_SESSION_CODE,
        {sessionId},
      ),
    ),
  );
}

/**
 * Ask friends to link their sessions with this one of the user's, live or over.
 * Makes the link if there's none. `unable` for one of them is one word for every
 * reason that isn't the user's to know.
 */
function inviteToJoinedSession(
  sessionId: DrinkingSessionId,
  userIDs: UserID[],
): Promise<JoinedSessionResult<JoinedSessionInvites>> {
  return run('inviteToJoinedSession', async () => {
    const failure = await settle(sessionId);
    if (failure) {
      return failure;
    }
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    const response = await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_JOINED_SESSION,
      {sessionId, userIds: [...new Set(userIDs)]},
    );
    return response?.joinedId
      ? {
          kind: 'ok',
          joinedID: response.joinedId,
          invites: response.invites ?? {},
        }
      : {kind: 'unknown'};
  });
}

/** Take back an invite the user sent. */
function cancelJoinedInvite(
  joinedID: JoinedSessionId,
  userID: UserID,
): Promise<JoinedSessionResult> {
  return run('cancelJoinedInvite', async () => {
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.CANCEL_JOINED_INVITE,
      {joinedId: joinedID, userId: userID},
    );
    return {kind: 'ok'};
  });
}

/**
 * Who is out behind a join code. Works signed out. With joined sessions off this
 * is the request it always was, and a joined session's code reads as a dead one.
 */
async function getJoinCodePreview(
  code: string,
): Promise<JoinedSessionResult<JoinCodePreview>> {
  try {
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    const response = await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_SHARED_SESSION_PREVIEW,
      isJoinedSessionsEnabled() ? {code, joined: true} : {code},
    );
    if (response?.joinedPreview) {
      return {kind: 'ok', type: 'joined', preview: response.joinedPreview};
    }
    return response?.sessionPreview
      ? {kind: 'ok', type: 'shared', preview: response.sessionPreview}
      : {kind: 'unknown'};
  } catch (error) {
    return getJoinedSessionFailure(error);
  }
}

/** The user's session that is running now, if they have one. */
function getLiveSessionId(): DrinkingSessionId | undefined {
  const live = LiveSessionCache.get();
  if (live?.id && live.ongoing) {
    return live.id;
  }
  // One that runs on another device, or that this one hasn't opened yet.
  const userID = getFirebaseAuth().currentUser?.uid;
  const sessions = userID
    ? omitHeldSession(sessionsByUser, heldDelete)?.[userID]
    : undefined;
  return DSUtils.getOngoingSessionId(sessions) ?? undefined;
}

/**
 * The ids of sessions asked for with a join that nobody answered. The server
 * may have started one all the same, so the next try asks for that one and not
 * for a second.
 */
const unansweredStarts = new Map<string, DrinkingSessionId>();

/** Whether the request may have been carried out with only its answer lost. */
function isUnanswered(error: unknown): boolean {
  const status = error instanceof HttpsError ? Number(error.status) : 0;
  return !(status >= 400 && status < 500);
}

/** A 422 that names no reason: here, that the id to start with is taken. */
function isStartedAlready(error: unknown): boolean {
  return (
    getSharedSessionErrorKind(error) === 'unprocessable' &&
    getJoinedSessionFailure(error).kind === 'unknown'
  );
}

/** What a join puts in the link. */
type OwnPart =
  | {sessionId: DrinkingSessionId}
  | {
      start: Omit<JoinedSessionStart, 'sessionId' | 'opened_from'>;

      /** What the started session was made by (`withOpenedFrom`) */
      openedFrom: SessionOpenedFrom;
    };

/** Join with one of the user's sessions, or with one the server starts. */
async function join(
  target: string,
  ownPart: OwnPart,
  leaveCurrent: boolean,
  send: (params: JoiningSessionParams) => Promise<Response | void>,
): Promise<JoinedSessionResult<JoinedSessionJoin>> {
  const consent = leaveCurrent ? {leaveCurrent} : {};
  if ('sessionId' in ownPart) {
    const failure = await settle(ownPart.sessionId);
    if (failure) {
      return failure;
    }
    return toJoin(
      await send({sessionId: ownPart.sessionId, ...consent}),
      ownPart.sessionId,
    );
  }

  const {start, openedFrom} = ownPart;
  const startKey = [
    getFirebaseAuth().currentUser?.uid,
    target,
    start.type,
  ].join('_');
  const lastAsked = unansweredStarts.get(startKey);
  // One that has got here since has had its evening, or is live and named above.
  const askedBefore =
    lastAsked &&
    start.type !== CONST.SESSION.TYPES.EDIT &&
    DS.getStoredSession(lastAsked)
      ? undefined
      : lastAsked;
  const sessionId = askedBefore ?? generatePushID();
  unansweredStarts.set(startKey, sessionId);
  let response: Response | void;
  try {
    response = await send({
      start: withOpenedFrom({sessionId, ...start}, openedFrom),
      ...consent,
    });
  } catch (error) {
    if (!isUnanswered(error)) {
      unansweredStarts.delete(startKey);
    }
    if (!askedBefore || !isStartedAlready(error)) {
      throw error;
    }
    // The last try got through, and the session is there.
    response = await send({sessionId, ...consent});
  }
  unansweredStarts.delete(startKey);
  return toJoin(response, sessionId, start.type);
}

/**
 * What a join came to. A session the server has just started is taken over the
 * way one started on another device is.
 */
async function toJoin(
  response: Response | void,
  sessionId: DrinkingSessionId,
  started?: JoinedSessionStart['type'],
): Promise<JoinedSessionResult<JoinedSessionJoin>> {
  if (!response?.joinedId) {
    return {kind: 'unknown'};
  }
  const landed = {
    kind: 'ok',
    joinedID: response.joinedId,
    sessionId: response.sessionId ?? sessionId,
  } as const;
  if (started === CONST.SESSION.TYPES.EDIT) {
    const sessionToEdit = await SharedSessionJoin.waitForOwnSession(
      landed.sessionId,
    );
    return {...landed, isLive: false, ...(sessionToEdit && {sessionToEdit})};
  }
  const live = LiveSessionCache.get();
  if (live?.id === landed.sessionId && live.ongoing) {
    return {...landed, isLive: true};
  }
  const isRunning =
    !!started || DS.getStoredSession(landed.sessionId)?.ongoing === true;
  return {
    ...landed,
    isLive:
      isRunning &&
      (await SharedSessionJoin.openJoinedSession(landed.sessionId)),
  };
}

/** The user's live session, or a new one that starts now. */
function getLivePart(): OwnPart {
  const liveId = getLiveSessionId();
  return liveId
    ? {sessionId: liveId}
    : {
        start: {
          start_time: Date.now(),
          timezone: DateUtils.getCurrentTimezone(),
          type: CONST.SESSION.TYPES.LIVE,
        },
        openedFrom: CONST.SESSION.OPENED_FROM.JOIN,
      };
}

/**
 * Link the user's live session with the ones behind `code`, or start theirs
 * with it when they have none. `leaveCurrent` once they've agreed to leave the
 * link their session is in.
 */
function joinWithCode(
  code: string,
  {leaveCurrent = false}: {leaveCurrent?: boolean} = {},
): Promise<JoinedSessionResult<JoinedSessionJoin>> {
  return run('joinWithCode', () =>
    join(code, getLivePart(), leaveCurrent, params =>
      // eslint-disable-next-line rulesdir/no-api-side-effects-method
      API.makeRequestWithSideEffects(
        SIDE_EFFECT_REQUEST_COMMANDS.JOIN_JOINED_SESSION,
        {code, ...params},
      ),
    ),
  );
}

/**
 * Accept an invite: with the session named, with one made for an evening that is
 * over, or like `joinWithCode` when neither is given.
 */
function acceptJoinedInvite(
  joinedID: JoinedSessionId,
  {sessionId, evening, leaveCurrent = false}: InviteAcceptance = {},
): Promise<JoinedSessionResult<JoinedSessionJoin>> {
  const getOwnPart = (): OwnPart => {
    if (sessionId) {
      return {sessionId};
    }
    if (!evening) {
      return getLivePart();
    }
    const {start_time: startTime, end_time: endTime, timezone} = evening;
    return {
      start: {
        start_time: startTime,
        end_time: endTime ?? startTime,
        timezone,
        type: CONST.SESSION.TYPES.EDIT,
      },
      openedFrom: CONST.SESSION.OPENED_FROM.JOIN,
    };
  };
  return run('acceptJoinedInvite', () =>
    join(joinedID, getOwnPart(), leaveCurrent, params =>
      // eslint-disable-next-line rulesdir/no-api-side-effects-method
      API.makeRequestWithSideEffects(
        SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_JOINED_INVITE,
        {joinedId: joinedID, accept: true, ...params},
      ),
    ),
  );
}

/** Decline an invite. */
function declineJoinedInvite(
  joinedID: JoinedSessionId,
): Promise<JoinedSessionResult> {
  return run('declineJoinedInvite', async () => {
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_JOINED_INVITE,
      {joinedId: joinedID, accept: false},
    );
    return {kind: 'ok'};
  });
}

/**
 * Take the user's session out of its link, during the evening or after. It keeps
 * every drink. Rounds they logged go out first: once they've left, those reach
 * nobody else.
 */
function leaveJoinedSession(
  sessionId: DrinkingSessionId,
): Promise<JoinedSessionResult> {
  return run('leaveJoinedSession', async () => {
    const failure = await settle(sessionId);
    if (failure) {
      return failure;
    }
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    await API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.LEAVE_JOINED_SESSION,
      {sessionId},
    );
    return {kind: 'ok'};
  });
}

/**
 * Read `command` into `key`. What this device holds goes when there's nothing to
 * see any more.
 */
function readIntoOnyx(
  command:
    | typeof READ_COMMANDS.OPEN_JOINED_SESSION
    | typeof READ_COMMANDS.OPEN_JOINED_ENTRIES,
  collection:
    | typeof ONYXKEYS.COLLECTION.JOINED_SESSION
    | typeof ONYXKEYS.COLLECTION.JOINED_ENTRIES,
  joinedID: JoinedSessionId,
): Promise<JoinedSessionResult> {
  return run(command, async () => {
    try {
      // eslint-disable-next-line rulesdir/no-api-side-effects-method
      await API.makeRequestWithSideEffects(command, {joinedId: joinedID});
      return {kind: 'ok'};
    } catch (error) {
      if (getSharedSessionErrorKind(error) === 'not_found') {
        Onyx.set(`${collection}${joinedID}`, null);
      }
      throw error;
    }
  });
}

/**
 * Read the link into `joinedSessions_<joinedID>`, for a member whose device
 * missed it. From then on the update stream keeps it current. `not_found` for
 * somebody who isn't in it.
 */
function openJoinedSession(
  joinedID: JoinedSessionId,
): Promise<JoinedSessionResult> {
  return readIntoOnyx(
    READ_COMMANDS.OPEN_JOINED_SESSION,
    ONYXKEYS.COLLECTION.JOINED_SESSION,
    joinedID,
  );
}

/**
 * Read the sessions in the link the user may see into
 * `joinedEntries_<joinedID>`, for the page behind a joint entry and for the
 * others' running numbers (`useOpenJoinedEntries`). For somebody who is in it, the update
 * stream keeps them current from then on. For somebody who isn't, `not_found`
 * with fewer than two to see.
 */
function openJoinedEntries(
  joinedID: JoinedSessionId,
): Promise<JoinedSessionResult> {
  return readOnce(joinedID, () =>
    readIntoOnyx(
      READ_COMMANDS.OPEN_JOINED_ENTRIES,
      ONYXKEYS.COLLECTION.JOINED_ENTRIES,
      joinedID,
    ),
  );
}

export {
  acceptJoinedInvite,
  cancelJoinedInvite,
  declineJoinedInvite,
  getJoinCodePreview,
  getJoinedSessionCode,
  getJoinedSessionFailure,
  inviteToJoinedSession,
  joinWithCode,
  leaveJoinedSession,
  openJoinedEntries,
  openJoinedSession,
  resetJoinedSessionCode,
};
export type {
  InviteAcceptance,
  JoinCodePreview,
  JoinedSessionCode,
  JoinedSessionFailure,
  JoinedSessionInvites,
  JoinedSessionJoin,
  JoinedSessionResult,
  PastEvening,
};
