import type {
  DrinkingSession,
  DrinkingSessionId,
  DrinkingSessionList,
  DrinkKey,
  DrinksToUnits,
  DrinksTimestamp,
  HeldSessionDelete,
  OngoingSessionSync,
  Preferences,
  SessionEntrySource,
  SessionOpenedFrom,
  SessionsPage,
  SessionVisibility,
  SessionWriteAckList,
  SharedSession,
  UnsyncedSessionWriteList,
  UserDataList,
  UserDrinkingSessionsList,
} from '@src/types/onyx';
import Log from '@libs/Log';
import * as Localize from '@libs/Localize';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import type {AddEntryOverrides} from '@libs/DrinkingSessionUtils';
import * as FeatureFlags from '@libs/FeatureFlags';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import getParkedSessionWrites from '@libs/getParkedSessionWrites';
import getPlatform from '@libs/getPlatform';
import {
  getArrivedEntries,
  getArrivedEntriesPatch,
  takesDrinksFromOthers,
  withArrivedEntries,
} from '@libs/JoinedSessionDrinks';
import {isJoinedSessionsEnabled} from '@libs/JoinedSessionUtils';
import * as LiveSessionCache from '@libs/LiveSessionCache';
import omitHeldSession from '@libs/omitHeldSession';
import * as LoggingFlow from '@libs/ProductEvents/LoggingFlow';
import {isSchemaV2Session, sumEntryUnits} from '@libs/SessionEntries';
import {getEntryPatch, isOlderVersion} from '@libs/SessionEntryVersions';
import {
  adaptOpsForSharedSession,
  buildEntryPatchOps,
  buildRenameOp,
  buildSessionDiffOps,
  buildSetBlackoutOp,
  buildSetCaptionOp,
  buildSetNoteOp,
  buildSetVisibilityOp,
} from '@libs/SessionOpBuilders';
import type {
  PendingSessionOp,
  SessionDiffOptions,
  SessionPatch,
} from '@libs/SessionOpBuilders';
import {getDefaultSessionVisibility} from '@libs/SessionVisibility';
import {
  isActiveSessionMember,
  isPendingRemoval,
} from '@libs/SharedSessionRights';
import {
  isSessionAdmin,
  isSharedSession,
  isSharedSessionsEnabled,
} from '@libs/SharedSessionUtils';
import * as GoneSessions from '@libs/GoneSessions';
import * as SessionHistory from '@libs/SessionHistory';
import {withPhotosOf} from '@libs/SessionRebase';
import * as SessionWindow from '@libs/SessionWindow';
import withOpenedFrom from '@libs/withOpenedFrom';
import type {DateString, UserID} from '@src/types/onyx/OnyxCommon';
import type {
  SessionEntry,
  SessionEntryId,
} from '@src/types/onyx/SessionEntries';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import DateUtils from '@libs/DateUtils';
import isEqual from 'lodash/isEqual';
import omitBy from 'lodash/omitBy';
import pickBy from 'lodash/pickBy';
import type {User} from 'firebase/auth';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import type {ErrorKey} from '@src/ERRORS';
import generatePushID from '@libs/generatePushID';
import Onyx from 'react-native-onyx';
import type {
  OnyxCollection,
  OnyxKey as OnyxStoreKey,
  OnyxUpdate,
} from 'react-native-onyx';
import * as API from '@libs/API';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import type Response from '@src/types/onyx/Response';
import type {OnyxData} from '@src/types/onyx/Request';
import type {
  OpenFriendDrinkingSessionsParams,
  OpenSessionsPageParams,
} from '@libs/API/parameters';
import type {OnyxKey} from '@src/ONYXKEYS';
import ONYXKEYS from '@src/ONYXKEYS';
import Navigation from '@libs/Navigation/Navigation';
import type {Route} from '@src/ROUTES';
import ROUTES from '@src/ROUTES';
import {getOwnDayStartHour} from '@libs/DayBoundary';
import {getStartOnDay} from '@libs/SessionDay';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import type {ValueOf} from 'type-fest';
import {InteractionManager} from 'react-native';
import showAlert from '@components/Alert';
import * as PersistedRequests from './PersistedRequests';
import * as QueuedOnyxUpdates from './QueuedOnyxUpdates';
import {sendSessionOp} from './SessionOps';

let ongoingSessionData: DrinkingSession | undefined;
Onyx.connect({
  key: ONYXKEYS.ONGOING_SESSION_DATA,
  callback: value => {
    // Assign unconditionally (including clearing on null) so the finalize/discard
    // `Onyx.set(ONGOING_SESSION_DATA, null)` actually drops this cached copy. The
    // debounced live persist reads this cache at flush time; a stale (ongoing:true)
    // copy would let it re-emit the session as ongoing after the finalize.
    ongoingSessionData = value ?? undefined;
    maybeResumeLiveSessionPersist();
    scheduleMatchToSharedSession();
  },
});

// Persisted bookkeeping for the live-session persist pipeline: which local edit
// stamp was enqueued to / acknowledged by the server. Debounce timers die with
// the JS runtime, so after an app kill this is the only record that the hydrated
// `ONGOING_SESSION_DATA` buffer holds edits the server has never seen. See
// `markLiveSessionEdited` / `hasUnsyncedLiveSessionEdits`.
let ongoingSessionSync: OngoingSessionSync | undefined;
// Onyx fires the initial connect callback (with undefined for an absent key)
// only after the storage read resolves. Until then "no marker" is
// indistinguishable from "marker not hydrated yet", and acting on the latter
// could roll back or wipe offline edits, so sync decisions wait for this flag.
let ongoingSessionSyncLoaded = false;
Onyx.connect({
  key: ONYXKEYS.ONGOING_SESSION_SYNC,
  callback: value => {
    ongoingSessionSyncLoaded = true;
    // A live flush that resolves after finalize/discard cleared the stamps
    // merges only its own fields back (`syncedAt` on success, the drop
    // bookkeeping on a rejection): a queued request cannot know the marker is
    // gone. Such a fragment names no session, so nothing can act on it; drop
    // it rather than let it linger. Unless a newer edit has already re-stamped
    // the key, in which case this callback is the stale one and the edit's
    // own write supersedes the fragment.
    if (value && !value.sessionId) {
      if (!ongoingSessionSync?.sessionId) {
        Onyx.set(ONYXKEYS.ONGOING_SESSION_SYNC, null);
      }
      return;
    }
    ongoingSessionSync = value ?? undefined;
    maybeResumeLiveSessionPersist();
  },
});

// Parked finalize writes (see `UNSYNCED_SESSION_WRITES`): kept in a module
// cache so the one-shot boot re-send below can read them without a React
// context, same pattern as the sync marker above.
let unsyncedSessionWrites: UnsyncedSessionWriteList | undefined;
let hasProcessedInitialUnsyncedWrites = false;
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope action-layer wiring with no React context to hang a useOnyx on, same as the sync-marker connection above
Onyx.connect({
  key: ONYXKEYS.UNSYNCED_SESSION_WRITES,
  callback: value => {
    unsyncedSessionWrites = value ?? undefined;
    // Re-enqueue parked writes exactly once per app run, on first hydration.
    // Entries parked later in THIS run are deliberately left alone until the
    // next run: the server just deterministically rejected them, so an
    // immediate replay would only fail again.
    if (!hasProcessedInitialUnsyncedWrites) {
      hasProcessedInitialUnsyncedWrites = true;
      resendUnsyncedSessionWrites();
    }
  },
});

// Per session, the server update that acknowledged this device's newest write
// to it (`SESSION_WRITE_ACKS`). Every session write stamps it through the
// `ONYX_UPDATE_TEMPLATE.LAST_UPDATE_ID` placeholder in its success data (see
// `OnyxUpdates.applyHTTPSOnyxUpdates`). `syncLocalLiveSessionData` compares it
// with the update the current full snapshot was taken at, to tell a snapshot
// older than a session's acknowledged state from a genuinely newer one.
let sessionWriteAcks: SessionWriteAckList | undefined;
let sessionWriteAcksLoaded = false;
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope action-layer wiring with no React context to hang a useOnyx on, same as the connections above
Onyx.connect({
  key: ONYXKEYS.SESSION_WRITE_ACKS,
  callback: value => {
    sessionWriteAcksLoaded = true;
    sessionWriteAcks = value ?? undefined;
    scheduleMatchToSharedSession();
  },
});

// A write the server refuses leaves the queue without an ack. What the live
// buffer held back while the write was pending is due then too.
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope action-layer wiring with no React context to hang a useOnyx on, same as the connections above
Onyx.connect({
  key: ONYXKEYS.PERSISTED_REQUESTS,
  callback: () => {
    scheduleMatchToSharedSession();
  },
});

/**
 * Success data stamping the server update that acknowledges a write to
 * `sessionId`. The placeholder is resolved from the response when the success
 * data is applied; the cast covers the string standing in for the number
 * until then.
 */
function sessionWriteAckData(sessionId: DrinkingSessionId): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.SESSION_WRITE_ACKS,
    value: {
      [sessionId]: CONST.ONYX_UPDATE_TEMPLATE.LAST_UPDATE_ID,
    } as unknown as SessionWriteAckList,
  };
}

/**
 * Re-enqueue every parked session write (a finalize the request queue
 * permanently dropped in an earlier run; see `saveDrinkingSessionData`). The
 * optimistic data resurfaces the session in the cached snapshot, and only a
 * successful delivery clears the parked entry, so the payload survives any
 * number of further failed runs. The user was told when the save was refused,
 * and isn't told again.
 */
function resendUnsyncedSessionWrites(): void {
  const entries = getParkedSessionWrites(unsyncedSessionWrites);
  if (entries.length === 0) {
    return;
  }
  Log.hmmm('[DrinkingSession] Re-enqueueing parked session writes', {
    count: entries.length,
  });
  entries.forEach(entry => {
    // Parked in an earlier run: its photos are as old as the park.
    const session = withCachedPhotos(
      entry.userID,
      entry.sessionId,
      entry.session,
    );
    API.write(
      WRITE_COMMANDS.UPDATE_SESSION,
      {
        sessionId: entry.sessionId,
        session,
        sessionIsLive: entry.sessionIsLive,
      },
      {
        optimisticData: cachedSessionReplace(
          entry.userID,
          entry.sessionId,
          session,
        ),
        rebaseData: cachedSessionReplace(
          entry.userID,
          entry.sessionId,
          session,
        ),
        successData: [
          {
            onyxMethod: Onyx.METHOD.MERGE,
            key: ONYXKEYS.UNSYNCED_SESSION_WRITES,
            value: {[entry.sessionId]: null},
          },
          sessionWriteAckData(entry.sessionId),
        ],
      },
    );
  });
}

// Cached copy of the user-data list so the session-write paths can read the
// current `earliest_session_at` without an extra Firebase round trip on every
// write. Authoritative state still lives in Firebase; this is just for the
// "is the new session a strict improvement?" shortcut.
let userDataList: UserDataList | undefined;
Onyx.connect({
  key: ONYXKEYS.USER_DATA_LIST,
  callback: value => {
    userDataList = value ?? undefined;
  },
});

// The cached snapshot of what the server last said each session looks like.
// The op path diffs a save against it (see `saveSessionThroughOps`), which
// needs it synchronously at save time, with no React context to hang a
// `useOnyx` on.
let cachedSessions: UserDrinkingSessionsList | undefined;
let cachedSessionsLoaded = false;
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope action-layer wiring; a save needs this synchronously and has no React context to hang a useOnyx on, same as the connections above
Onyx.connect({
  key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
  callback: value => {
    cachedSessionsLoaded = true;
    cachedSessions = value ?? undefined;
    scheduleMatchToSharedSession();
  },
});

// The session just deleted, while that can still be undone. Until the delete is
// sent, the cached list has it as it was (`actions/SessionDelete`).
let heldSessionDelete: HeldSessionDelete | undefined;
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope action-layer wiring with no React context to hang a useOnyx on, same as the connections above
Onyx.connect({
  key: ONYXKEYS.HELD_SESSION_DELETE,
  callback: value => {
    heldSessionDelete = value ?? undefined;
  },
});

// The shared sessions this device holds whole (`sharedSessions_<id>`). Sending
// an op reads who a shared session's admin is from here (`sendSessionOps`),
// outside React like the snapshot above.
let sharedSessions: OnyxCollection<SharedSession> | undefined;
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope action-layer wiring; an op is adapted to a shared session synchronously as it is sent, with no React context to hang a useOnyx on, same as the connections above
Onyx.connect({
  key: ONYXKEYS.COLLECTION.SHARED_SESSION,
  waitForCollectionCallback: true,
  callback: value => {
    sharedSessions = value ?? undefined;
    scheduleMatchToSharedSession();
  },
});

/** The whole shared session `sessionId`, if this device holds it. */
function getHeldSharedSession(
  sessionId: DrinkingSessionId,
): SharedSession | undefined {
  return (
    sharedSessions?.[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`] ??
    undefined
  );
}

/**
 * The live buffer's session, when it is one the shared session's own data may
 * change now, and `undefined` otherwise. A write still on its way keeps the
 * buffer as it is until the server has it: the buffer is ahead of the shared
 * session by just that write, and its rollback, should the server refuse it,
 * writes to the buffer. It is asked again when the write is settled, whichever
 * way.
 */
function getSettledLiveSession():
  (DrinkingSession & {id: DrinkingSessionId}) | undefined {
  const live = ongoingSessionData;
  if (
    !live?.id ||
    !live.ongoing ||
    !sessionWriteAcksLoaded ||
    !isSharedSessionsEnabled() ||
    hasUnacknowledgedLocalEdits(live)
  ) {
    return undefined;
  }
  return {...live, id: live.id};
}

/**
 * Whether the shared session `sessionId` is over for the user: closed, or going
 * on without them.
 */
function isSharedSessionOver(sessionId: DrinkingSessionId): boolean {
  const uid = getFirebaseAuth().currentUser?.uid;
  const shared = getHeldSharedSession(sessionId);
  const stored = uid ? cachedSessions?.[uid]?.[sessionId] : undefined;
  const isFormerMember =
    !!stored?.member_status && !isActiveSessionMember(shared, uid);
  return shared?.ongoing === false || isFormerMember;
}

/** The signed-in user's sessions, as every screen shows them. */
function getOwnCachedSessions(): DrinkingSessionList | undefined {
  const uid = getFirebaseAuth().currentUser?.uid;
  return uid
    ? omitHeldSession(cachedSessions, heldSessionDelete)?.[uid]
    : undefined;
}

/** The session open in the edit screen. Two while one screen replaces another. */
const editedSessionIds: DrinkingSessionId[] = [];

/**
 * Keep a session out of the live buffer while the edit screen has it open
 * (`canBecomeLive`). The edit buffer can't tell: it keeps the session after the
 * screen is left without saving.
 *
 * @returns Call it when the screen closes
 */
function holdForEditing(sessionId: DrinkingSessionId): () => void {
  editedSessionIds.push(sessionId);
  return () => {
    editedSessionIds.splice(editedSessionIds.indexOf(sessionId), 1);
    scheduleMatchToSharedSession();
  };
}

/**
 * Whether a session the cached list has as running may go into the live buffer
 * now.
 *
 * Not with a write to it on its way: a drink arrives in the cached list with
 * the server's answer. And not while it's open in the edit screen: taps there
 * would go to the live buffer and out at once, unseen, and saving would end the
 * session everywhere but in the live buffer.
 */
function canBecomeLive(sessionId: DrinkingSessionId): boolean {
  return (
    !hasPendingSessionWrite(sessionId) && !editedSessionIds.includes(sessionId)
  );
}

/**
 * The session that is live again once the shared session `sessionId` is over
 * for the user: the newest other one that is running. As a rule it's the one
 * they kept separate when they joined (RFC decision 22). `undefined` when there
 * is none, or `sessionId` isn't a shared session.
 */
function getSessionToResume(
  sessionId: DrinkingSessionId,
  sessions = getOwnCachedSessions(),
): (DrinkingSession & {id: DrinkingSessionId}) | undefined {
  if (!isSharedSessionId(sessionId)) {
    return undefined;
  }
  const others = omitBy(
    sessions,
    (_session, id) => id === sessionId || isSharedSessionOver(id),
  );
  const id = DSUtils.getOngoingSessionId(others);
  return id ? {...others[id], id} : undefined;
}

/**
 * Take a shared session that is over for the user out of the live buffer, and
 * let the one they kept separate take its place (`clearLiveBufferOf`). As long
 * as that one has to wait (`canBecomeLive`), the buffer stays as it is, like
 * with a write to the shared session on its way (`getSettledLiveSession`).
 */
function closeLiveSharedSession(
  sessionId: DrinkingSessionId,
  sessions = getOwnCachedSessions(),
): void {
  const next = getSessionToResume(sessionId, sessions);
  if (next && !canBecomeLive(next.id)) {
    return;
  }
  Log.info('[DrinkingSession] The shared live session is over', false, {
    sessionId,
    resumedSessionId: next?.id,
  });
  clearLiveBufferOf(sessionId, sessions);
}

/**
 * Take the live buffer's shared session out once it is over for the user:
 * closed by the admin or the stale-session sweep, or going on without them,
 * because they left or were removed.
 *
 * The shared document says the first: the member's own slice follows, but a
 * snapshot older than the member's last op is held back
 * (`syncLocalLiveSessionData`), and the buffer must not wait for the next full
 * one. For the second there is no document any more, and the user's own copy
 * says it. The live screen then takes its closed-elsewhere path (Kiroku#1934).
 * The server takes late drinks for 12 hours after the close.
 *
 * It goes by the session's id, not by the data of the write that ended it: by
 * the time a queued leave is answered, the user may be in another session.
 */
function clearLiveBufferOfClosedSharedSession(): void {
  const live = getSettledLiveSession();
  if (!live || !cachedSessionsLoaded || !isSharedSessionOver(live.id)) {
    return;
  }
  closeLiveSharedSession(live.id);
}

/**
 * Whether the server's copy of a session has every drink the live buffer has,
 * and none in an older version.
 */
function hasDrinksOf(stored: DrinkingSession, live: DrinkingSession): boolean {
  return Object.entries(live.entries ?? {}).every(([entryId, mine]) => {
    const theirs = stored.entries?.[entryId];
    return theirs ? !isOlderVersion(theirs, mine) : !!mine.deleted;
  });
}

/**
 * Whether a session the server closed by itself is still the one in use. It
 * goes by two signs, and this device can know better about both:
 *
 * - another session was started. One that was started earlier can arrive late,
 *   from a device that was offline, and is not what the user moved on to;
 * - nothing was logged for a long time. A device that was offline can have
 *   drinks from after that.
 *
 * Which of two sessions came first is told by their ids: they sort by when they
 * were made, and a start can be changed.
 */
function isStillInUse(
  sessionId: DrinkingSessionId,
  stored: DrinkingSession,
  sessions: DrinkingSessionList | undefined,
): boolean {
  const entries = Object.values(stored.entries ?? {});
  const closedAt = stored.end_time;
  // The server closes a session at its last drink, which can have been removed
  // since. A later end is the user's.
  const lastTs = Math.max(stored.start_time, ...entries.map(({ts}) => ts));
  if (!stored.auto_closed || !closedAt || closedAt > lastTs) {
    return false;
  }
  const others = Object.entries(sessions ?? {}).filter(
    ([id, session]) =>
      id !== sessionId && session?.type === CONST.SESSION.TYPES.LIVE,
  );
  // Moved on, even if that one is over by now too.
  if (others.some(([id]) => id > sessionId)) {
    return false;
  }
  return (
    others.some(([, session]) => session.ongoing) ||
    entries.some(entry => !entry.deleted && entry.ts > closedAt)
  );
}

/** The session last taken out of the live buffer because it was ended elsewhere. */
let endedElsewhereId: DrinkingSessionId | undefined;

/**
 * The stored copy of the session that was just taken away, for what the user
 * still does to it: its screen takes taps while it closes, and a note can be
 * open on top of it for minutes. The server takes changes to an ended session.
 */
function getSessionEndedElsewhere(
  sessionId: DrinkingSessionId | undefined,
): (DrinkingSession & {id: DrinkingSessionId}) | undefined {
  if (!sessionId || sessionId !== endedElsewhereId) {
    return undefined;
  }
  const stored = getOwnCachedSessions()?.[sessionId];
  return stored && shouldUseSessionOps(stored)
    ? {...stored, id: sessionId}
    : undefined;
}

/**
 * Take the user's own session out of the live buffer once it was ended
 * somewhere else: on another device, in another tab, by the stale-session
 * sweep.
 *
 * `syncLocalLiveSessionData` leaves it in when this device has written to the
 * session since the last full snapshot: for all it knows, a copy that says
 * "ended" is older than the write. But a session that was ended is never opened
 * again, so the server's `ongoing: false` holds however old the copy is. What
 * the copy may still lack is a drink, so the buffer stays for now
 *
 * - while a write to the session is on its way, or the queue an earlier run
 *   left behind isn't read yet;
 * - while the copy is behind on a drink. The write can be answered already with
 *   its data still to come, held back by a gap in the updates;
 * - when the copy doesn't say, or there is none: an older snapshot doesn't know
 *   a new session;
 * - when the server closed it by itself and the user is still in it
 *   (`isStillInUse`);
 * - for a legacy session, whose drinks have no ids to compare, and for a shared
 *   one, which has its own way out (`clearLiveBufferOfClosedSharedSession`).
 *
 * The next full snapshot settles what stays in longer than that.
 */
function clearLiveBufferOfEndedSession(): void {
  const live = LiveSessionCache.get();
  const buffered = ongoingSessionData;
  if (
    !live?.id ||
    !live.ongoing ||
    live.id !== buffered?.id ||
    !ongoingSessionSyncLoaded ||
    !PersistedRequests.hasLoaded() ||
    !isSchemaV2Session(live) ||
    isSharedSessionId(live.id) ||
    hasUnacknowledgedLocalEdits(live)
  ) {
    return;
  }
  const sessions = getOwnCachedSessions();
  const stored = sessions?.[live.id];
  if (
    stored?.ongoing !== false ||
    !hasDrinksOf(stored, live) ||
    // Behind the other in a browser tab when the taps were in another one.
    !hasDrinksOf(stored, buffered) ||
    isStillInUse(live.id, stored, sessions)
  ) {
    return;
  }
  Log.info('[DrinkingSession] The live session was ended elsewhere', false, {
    sessionId: live.id,
  });
  endedElsewhereId = live.id;
  clearLiveBufferOf(live.id).then(() => {
    // Starting another session ends this one, so there may be one to show
    // instead. Unless the user has started one here meanwhile.
    if (!LiveSessionCache.get()?.ongoing) {
      syncLocalLiveSessionData(getOwnCachedSessions());
    }
  });
}

/**
 * The name and the times of the shared session, where the live buffer has
 * others: the host changed them, or the user did on another device.
 */
function getNewSharedMeta(
  shared: SharedSession | undefined,
  live: DrinkingSession,
): SessionPatch {
  if (!shared) {
    return {};
  }
  const {name, start_time: startTime, timezone} = shared;
  return {
    // A name that was cleared is gone from the shared session.
    ...((name ?? '') !== (live.name ?? '') && {name: name ?? null}),
    ...(startTime && startTime !== live.start_time && {start_time: startTime}),
    ...(timezone && timezone !== live.timezone && {timezone}),
  };
}

/**
 * Bring the user's drinks in the live buffer up to what the shared session says
 * of them: a drink someone else logged for them (a round), an edit or a removal
 * by whoever logged it, a drink handed back on another device. The buffer is
 * where the live screen, Home and the units read the user's own drinks from.
 * The name and the times come along, which are the host's to change.
 *
 * All of it arrives in the shared session and in the user's stored copy. The
 * buffer takes neither by itself once this device has written to the session
 * (`syncLocalLiveSessionData` waits for the next full snapshot), so a drink
 * from someone else's round would count for nobody until then.
 */
function matchLiveBufferToSharedSession(): void {
  const live = getSettledLiveSession();
  const uid = getFirebaseAuth().currentUser?.uid;
  const shared = live ? getHeldSharedSession(live.id) : undefined;
  if (
    !live ||
    !uid ||
    // The buffer of a closed one is being emptied, not filled.
    shared?.ongoing === false ||
    !isActiveSessionMember(shared, uid)
  ) {
    return;
  }
  const patch: Record<SessionEntryId, unknown> = {};
  Object.entries(shared?.entries ?? {}).forEach(([entryId, entry]) => {
    const mine = live.entries?.[entryId];
    if (mine && isOlderVersion(entry, mine)) {
      return;
    }
    if (entry.target_uid !== uid) {
      if (mine) {
        patch[entryId] = null;
      }
      return;
    }
    if (isEqual(mine, entry)) {
      return;
    }
    patch[entryId] = getEntryPatch(entry, mine);
  });
  const change = getNewSharedMeta(shared, live);
  if (Object.keys(patch).length > 0) {
    change.entries = patch;
  }
  if (Object.keys(change).length > 0) {
    // The next tap on one of these drinks reads the cache.
    LiveSessionCache.patch(live.id, change);
    Onyx.update([liveBufferApplier()(change)]);
  }
}

/** The signed-in user's stored copy of one of their sessions, as it is now. */
function getStoredSession(
  sessionId: DrinkingSessionId,
): DrinkingSession | undefined {
  const uid = getFirebaseAuth().currentUser?.uid;
  return uid ? cachedSessions?.[uid]?.[sessionId] : undefined;
}

/**
 * Bring what others did to the user's own live session into the live buffer: a
 * drink from their round, a round they took back, and the link itself, which
 * the server puts on the session. All of it lands in the stored copy alone.
 *
 * Unlike a shared session, this one has no document of its own: the stored copy
 * is all there is to match, and it may be behind the buffer. So a drink is only
 * added, or replaced by a newer version of itself, and one the stored copy
 * lacks stays (`getArrivedEntries`).
 *
 * Not while a write to the session is on its way, for the reason given at
 * `getSettledLiveSession`. It runs again when the last one settles.
 *
 * @returns whether the buffer is about to change
 */
function matchLiveBufferToStoredSession(): boolean {
  const live = ongoingSessionData;
  if (
    !live?.id ||
    !live.ongoing ||
    !cachedSessionsLoaded ||
    !sessionWriteAcksLoaded ||
    !isJoinedSessionsEnabled() ||
    isSharedSessionId(live.id)
  ) {
    return false;
  }
  const stored = getStoredSession(live.id);
  if (
    // A piece of a session says nothing about the rest of it.
    !stored?.start_time ||
    (!takesDrinksFromOthers(stored) && !takesDrinksFromOthers(live)) ||
    hasUnacknowledgedLocalEdits(live)
  ) {
    return false;
  }
  const change: SessionPatch = {};
  const arrived = getArrivedEntries(stored, live);
  if (Object.keys(arrived).length > 0) {
    change.entries = getArrivedEntriesPatch(arrived, live);
  }
  if (stored.joined_id !== live.joined_id) {
    change.joined_id = stored.joined_id ?? null;
  }
  if (Object.keys(change).length === 0) {
    return false;
  }
  // The next tap counts the units on the cache.
  LiveSessionCache.patch(live.id, change);
  Onyx.update([liveBufferApplier()(change)]);
  return true;
}

/** The session the edit screen was last opened with, as it was then. */
let editStartedFrom:
  {sessionId: DrinkingSessionId; session: DrinkingSession} | undefined;

/**
 * `session` with the drinks others have put into it that its buffer hasn't
 * taken in yet: a write of the user's own was on its way, or the drink got here
 * a moment ago. For whatever ends, saves or counts the session as a whole.
 *
 * @param isEdit Whether it comes from the edit screen, whose changes nobody has
 *   been told of yet
 */
function withDrinksFromOthers(
  session: DrinkingSession,
  sessionId: DrinkingSessionId | undefined = session.id,
  isEdit = false,
): DrinkingSession {
  if (
    !sessionId ||
    !isJoinedSessionsEnabled() ||
    isSharedSessionId(sessionId)
  ) {
    return session;
  }
  const stored = getStoredSession(sessionId);
  if (!isEdit) {
    return withArrivedEntries(session, stored);
  }
  // Not known after a restart. What the user has open is all there is to go by
  // then.
  const startedFrom =
    editStartedFrom?.sessionId === sessionId ? editStartedFrom.session : stored;
  return withArrivedEntries(session, stored, startedFrom);
}

let isMatchScheduled = false;

/**
 * Bring the live buffer in line with its shared session, take in what others did
 * to a joined one, or empty the buffer when its session (joined, shared or on
 * its own) is over, once everything that is changing now has
 * changed. Asked for whenever one of the things that go into it does: the
 * buffer, the shared session, the cached list, and the writes still on their
 * way.
 *
 * One answer, or one rollback, changes several of them, and each callback here
 * hears of its own in turn. In between, the buffer and the shared session are
 * one step apart, and a match then would take a change that was just undone for
 * someone else's. The cached list can be a step behind too, and still have a
 * session as running that the same answer ended.
 */
function scheduleMatchToSharedSession(): void {
  if (isMatchScheduled) {
    return;
  }
  isMatchScheduled = true;
  setTimeout(() => {
    isMatchScheduled = false;
    clearLiveBufferOfClosedSharedSession();
    matchLiveBufferToSharedSession();
    // What is written into the buffer gets there a moment later, so a buffer
    // emptied now would end up with just that in it. It lands first, and the
    // buffer's own change brings us back here.
    if (!matchLiveBufferToStoredSession()) {
      clearLiveBufferOfEndedSession();
    }
  }, 0);
}

// The user's own preferences, for the visibility a new session starts with
// (`withSchemaV2Meta`). Read when a session is created, outside React.
let preferences: Preferences | undefined;
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope action-layer wiring; creating a session needs this synchronously and has no React context to hang a useOnyx on, same as the connections above
Onyx.connect({
  key: ONYXKEYS.PREFERENCES,
  callback: value => {
    preferences = value ?? undefined;
  },
});

/**
 * The session with the photo records the cached snapshot holds for it.
 *
 * Photos have their own write path: the image finalize step adds one and
 * `deleteSessionPhoto` removes one, and both land in the cached snapshot,
 * never in an editing buffer. A whole-session upsert (`UPDATE_SESSION`)
 * replaces the stored session, `photos` included, so one built from a buffer
 * would wipe every photo added since the buffer was filled, or bring back one
 * that was removed. Every such write takes `photos` from the snapshot. A
 * session the snapshot doesn't hold keeps its own.
 *
 * It also leaves out `drinksTimeParts`, which the app used to keep on a session.
 * Nothing reads it anymore, and old copies on the device may still have it.
 */
function withCachedPhotos(
  userID: UserID | undefined,
  sessionId: DrinkingSessionId,
  session: DrinkingSession,
): DrinkingSession {
  return withPhotosOf(
    userID ? cachedSessions?.[userID]?.[sessionId] : undefined,
    omitBy(
      session,
      (_value, key) => key === 'drinksTimeParts',
    ) as DrinkingSession,
  );
}

/**
 * Optimistic `merge cachedDrinkingSessions { [uid]: { [sessionId]: session } }`,
 * mirroring the `onyxData` the kiroku-api sessions endpoints emit. A `null`
 * `session` removes it from the cached snapshot (Onyx merge-delete semantics).
 */
function cachedSessionPatch(
  uid: UserID,
  sessionId: DrinkingSessionId,
  session: DrinkingSession | null,
): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[uid]: {[sessionId]: session}},
  };
}

/** Optimistic `merge userDataList { [uid]: { earliest_session_at } }`. */
function earliestPatch(uid: UserID, earliest: number): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.USER_DATA_LIST,
    value: {[uid]: {earliest_session_at: earliest}},
  };
}

/**
 * Optimistic data for a session upsert: the cached-snapshot merge plus, when the
 * new `start_time` strictly lowers the floor (or there is no floor yet), the
 * `earliest_session_at` merge. Non-strict edits (which may move the previously
 * earliest session later) are left to the server, which recomputes the floor and
 * returns/pushes the authoritative value — the inline response is idempotent.
 */
function sessionUpsertOptimisticData(
  uid: UserID,
  sessionId: DrinkingSessionId,
  session: DrinkingSession,
): OnyxUpdate[] {
  const optimisticData: OnyxUpdate[] = [
    cachedSessionPatch(uid, sessionId, session),
  ];
  const currentEarliest = userDataList?.[uid]?.earliest_session_at;
  if (currentEarliest === undefined || session.start_time < currentEarliest) {
    optimisticData.push(earliestPatch(uid, session.start_time));
  }
  return optimisticData;
}

/**
 * Optimistic CLEAN REPLACE of a cached session: delete the entry, then re-add it
 * in the same `Onyx.update` batch. A plain merge can't drop drinks the user
 * removed during the session (Onyx merge keeps keys omitted from the new value),
 * so finishing/editing a session that had drinks removed would leave those
 * removed drinks accumulated in the cached snapshot — the saved session would then
 * display far more drinks/units than it actually has. Replacing clears that.
 */
function cachedSessionReplace(
  uid: UserID,
  sessionId: DrinkingSessionId,
  session: DrinkingSession,
): OnyxUpdate[] {
  return [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      value: {[uid]: {[sessionId]: null}},
    },
    cachedSessionPatch(uid, sessionId, session),
  ];
}

/**
 * Optimistic data for finalizing/saving a session. Like
 * `sessionUpsertOptimisticData`, but clean-replaces the cached snapshot (see
 * `cachedSessionReplace`) so drinks removed during the session don't linger in the
 * cache and inflate the saved session's unit count.
 */
function sessionFinalizeOptimisticData(
  uid: UserID,
  sessionId: DrinkingSessionId,
  session: DrinkingSession,
): OnyxUpdate[] {
  const optimisticData = cachedSessionReplace(uid, sessionId, session);
  const currentEarliest = userDataList?.[uid]?.earliest_session_at;
  if (currentEarliest === undefined || session.start_time < currentEarliest) {
    optimisticData.push(earliestPatch(uid, session.start_time));
  }
  return optimisticData;
}

// let editSessionData: DrinkingSession | undefined;
// Onyx.connect({
//   key: ONYXKEYS.EDIT_SESSION_DATA,
//   callback: value => {
//     if (!value) {
//       return;
//     }
//     editSessionData = value;
//   },
// });

/**
 * Set the edit session data object in Onyx so that it can be modified. This function should be called only if the relevant object already exists in the onyx database.
 *
 * @param sessionId The ID of the session
 * @param newData The new data to set
 */
async function updateLocalData(
  onyxKey: OnyxKey,
  newData: DrinkingSession | null,
  sessionId?: DrinkingSessionId,
): Promise<void> {
  let dataToSet: DrinkingSession | null = null;
  if (newData) {
    if (!sessionId) {
      throw new Error('You must specify the session ID.');
    }
    dataToSet = {id: sessionId, ...newData};
  }
  // Keep the synchronous cache in lockstep with this write so a follow-up mutation
  // reads the fresh value rather than waiting on the async Onyx.connect refresh.
  DSUtils.setLocalSessionCache(onyxKey, dataToSet ?? undefined);
  await Onyx.set(onyxKey, dataToSet);
}

// Server persistence for the live (ongoing) session is debounced so rapid drink
// taps stay snappy: each mutation writes `ONGOING_SESSION_DATA` synchronously
// (instant UI) and only (re)arms this timer, so a burst of taps coalesces into a
// single `UPDATE_SESSION` once the user pauses. The write carries NO optimistic
// `cachedDrinkingSessions` data on purpose — that snapshot feeds Home/Stats,
// which sit behind the live modal; merging into it on every tap re-rendered them
// on the touch frame. The server echo updates the snapshot once the request
// resolves, off the touch frame. Finalize/discard call `cancelLiveSessionPersist`
// and then write the full session themselves, so a debounced live write can never
// land after them.
const LIVE_SESSION_PERSIST_DEBOUNCE_MS = 500;
// How many consecutive permanent drops of an enqueued live flush (deterministic
// server rejections) the automatic re-arm tolerates at full speed (one
// debounce window apart). Past that it keeps re-arming, but only once per
// cooldown that doubles from `LIVE_FLUSH_DROP_COOLDOWN_MS` up to
// `LIVE_FLUSH_DROP_COOLDOWN_MAX_MS`, so a payload the server always rejects
// costs one request every few minutes rather than a tight loop, while a
// rejection that clears (a server-side fix, a deploy) is picked up without
// waiting for the user's next edit. See `maybeResumeLiveSessionPersist`.
const MAX_LIVE_FLUSH_DROPS = 3;
let liveSessionPersistTimer: ReturnType<typeof setTimeout> | null = null;
let liveSessionPersistInteraction: {cancel: () => void} | null = null;
// Armed while the re-arm is in its slow phase (see above): fires one
// `scheduleLiveSessionPersist` after the cooldown.
let liveFlushCooldownTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Whether a debounced live-session persist is armed or deferred but not yet sent.
 * While true this device has un-persisted live edits, so the cached snapshot lags
 * the local `ONGOING_SESSION_DATA` buffer — `syncLocalLiveSessionData` uses this
 * to avoid rolling the buffer back to the (older) snapshot.
 */
function hasPendingLiveSessionPersist(): boolean {
  return (
    liveSessionPersistTimer !== null ||
    liveSessionPersistInteraction !== null ||
    liveFlushCooldownTimer !== null
  );
}

/** Cancel a cooldown re-arm (see `maybeResumeLiveSessionPersist`), if any. */
function cancelLiveFlushCooldown(): void {
  if (liveFlushCooldownTimer) {
    clearTimeout(liveFlushCooldownTimer);
    liveFlushCooldownTimer = null;
  }
}

/** Cancel a scheduled-but-not-yet-sent debounced live-session persist. */
function cancelLiveSessionPersist(): void {
  cancelLiveFlushCooldown();
  if (liveSessionPersistTimer) {
    clearTimeout(liveSessionPersistTimer);
    liveSessionPersistTimer = null;
  }
  if (liveSessionPersistInteraction) {
    liveSessionPersistInteraction.cancel();
    liveSessionPersistInteraction = null;
  }
}

/**
 * Record a local edit to the live-session buffer. The stamp is written both to
 * the synchronous cache and to persisted Onyx so it survives an app kill:
 * `editedAt > syncedAt` marks the buffer as holding edits the server never
 * acknowledged, and `editedAt > enqueuedAt` marks edits that never even reached
 * the request queue (killed inside the debounce window) and so must be
 * re-enqueued on the next launch. Strictly monotonic (`prev + 1` floor) so an
 * edit landing in the same millisecond as a flush still reads as newer.
 */
function markLiveSessionEdited(sessionId: DrinkingSessionId): void {
  const previous =
    ongoingSessionSync?.sessionId === sessionId
      ? ongoingSessionSync
      : undefined;
  const next: OngoingSessionSync = {
    // A changed session id starts fresh stamps; stale enqueued/synced values
    // from an older session must not mask the new session's edits.
    ...(previous ?? {}),
    sessionId,
    editedAt: Math.max(Date.now(), (previous?.editedAt ?? 0) + 1),
  };
  // A new edit is a new payload: it gets a fresh drop budget (see
  // `maybeResumeLiveSessionPersist`).
  delete next.flushDropCount;
  ongoingSessionSync = next;
  Onyx.set(ONYXKEYS.ONGOING_SESSION_SYNC, next);
}

/**
 * Whether the live-session buffer holds local edits for `sessionId` that no
 * successful `UPDATE_SESSION` has acknowledged yet. While true, the cached
 * snapshot cannot reflect those edits (the live persist deliberately writes no
 * optimistic snapshot data), so the buffer must stay authoritative and must not
 * be rolled back to the snapshot. Survives restarts, unlike the in-memory
 * `hasPendingLiveSessionPersist`.
 */
function hasUnsyncedLiveSessionEdits(sessionId: DrinkingSessionId): boolean {
  return (
    ongoingSessionSync?.sessionId === sessionId &&
    ongoingSessionSync.editedAt > (ongoingSessionSync.syncedAt ?? 0)
  );
}

/**
 * Clear the live-session sync bookkeeping. Called when the live session stops
 * existing as such: on start (fresh session, fresh stamps), and on finalize/
 * discard (those requests carry the full session themselves, so any stamps are
 * moot and must not linger to shadow a future session).
 */
function clearLiveSessionSyncState(): void {
  ongoingSessionSync = undefined;
  Onyx.set(ONYXKEYS.ONGOING_SESSION_SYNC, null);
}

/**
 * Re-arm the debounced live persist after a restart when the hydrated buffer
 * holds edits that never reached the request queue (the app was killed inside
 * the debounce window). Runs from both hydration callbacks above, so it fires
 * once both the buffer and the sync stamps are available, whichever lands
 * last. Guarded by `enqueuedAt` (not `syncedAt`): edits that are already
 * queued offline replay by themselves, and only THIS device's un-enqueued
 * edits may trigger a write, so a device that merely adopted the session
 * cross-device never re-emits stale data.
 */
function maybeResumeLiveSessionPersist(): void {
  const session = ongoingSessionData;
  const sync = ongoingSessionSync;
  if (!session?.ongoing || !session.id || sync?.sessionId !== session.id) {
    return;
  }
  if (sync.editedAt <= Math.max(sync.enqueuedAt ?? 0, sync.syncedAt ?? 0)) {
    return;
  }
  if (hasPendingLiveSessionPersist()) {
    return;
  }
  // The request queue permanently dropped this payload several times in a row
  // (deterministic server rejections; transient failures never drop). Keep
  // re-arming, but slowly: one flush per cooldown, doubling with every further
  // drop. The buffer stays guarded locally meanwhile (`syncedAt` never
  // advanced), and the next explicit edit resets the count, so a fresh payload
  // goes out at full speed again.
  const flushDropCount = sync.flushDropCount ?? 0;
  if (flushDropCount >= MAX_LIVE_FLUSH_DROPS) {
    const cooldownMs = Math.min(
      CONST.NETWORK.LIVE_FLUSH_DROP_COOLDOWN_MS *
        2 ** (flushDropCount - MAX_LIVE_FLUSH_DROPS),
      CONST.NETWORK.LIVE_FLUSH_DROP_COOLDOWN_MAX_MS,
    );
    Log.hmmm(
      '[DrinkingSession] Live flush dropped too many times; re-arming after a cooldown',
      {sessionId: session.id, flushDropCount, cooldownMs},
    );
    liveFlushCooldownTimer = setTimeout(() => {
      liveFlushCooldownTimer = null;
      scheduleLiveSessionPersist();
    }, cooldownMs);
    return;
  }
  scheduleLiveSessionPersist();
}

/**
 * Persist the current live session via kiroku-api. Reads the latest
 * `ONGOING_SESSION_DATA` at flush time (not a captured snapshot) so it always
 * sends the newest drinks; if the session was finalized/discarded in the
 * meantime the cache is already cleared and there is nothing to send. The server
 * upserts the session and — because `sessionIsLive` — mirrors it into the user's
 * live status for cross-device visibility.
 */
function flushLiveSessionPersist(): void {
  const buffered = ongoingSessionData;
  if (!buffered?.ongoing || !buffered.id) {
    return;
  }
  // The buffer never holds photos added while the session runs, and this
  // write replaces the stored session whole.
  const session = withCachedPhotos(
    getFirebaseAuth().currentUser?.uid,
    buffered.id,
    buffered,
  );
  // Stamp how far this flush covers the local edits: `enqueuedAt` synchronously
  // (the request now exists in the persisted queue, so a restart must not
  // re-enqueue these edits), `syncedAt` via successData (only a successful
  // response proves the server, and therefore any future snapshot, has them).
  const sync = ongoingSessionSync;
  const coversEditedAt =
    sync?.sessionId === buffered.id ? sync.editedAt : undefined;
  if (sync && coversEditedAt !== undefined) {
    ongoingSessionSync = {...sync, enqueuedAt: coversEditedAt};
    Onyx.merge(ONYXKEYS.ONGOING_SESSION_SYNC, {enqueuedAt: coversEditedAt});
  }
  API.write(
    WRITE_COMMANDS.UPDATE_SESSION,
    {
      sessionId: buffered.id,
      session,
      sessionIsLive: true,
    },
    coversEditedAt === undefined
      ? {successData: [sessionWriteAckData(buffered.id)]}
      : {
          successData: [
            {
              onyxMethod: Onyx.METHOD.MERGE,
              key: ONYXKEYS.ONGOING_SESSION_SYNC,
              value: {syncedAt: coversEditedAt},
            },
            sessionWriteAckData(buffered.id),
          ],
          // Applied only if the request queue permanently drops this request
          // (a deterministic server rejection; transient
          // failures are never dropped). Clearing `enqueuedAt` re-opens the
          // "never reached the queue" state, so the next hydration or edit
          // re-arms the persist and the following full-session flush re-sends
          // everything; `flushDropCount` slows that loop down (see
          // `maybeResumeLiveSessionPersist`).
          failureData: [
            {
              onyxMethod: Onyx.METHOD.MERGE,
              key: ONYXKEYS.ONGOING_SESSION_SYNC,
              value: {
                enqueuedAt: null,
                flushDropCount: (sync?.flushDropCount ?? 0) + 1,
              },
            },
          ],
        },
  );
}

/**
 * Record a local live-session mutation: stamp it as un-synced (so it survives
 * an app kill as "the server never saw this") and (re)arm the debounced
 * persist. Every live mutator funnels through this; `sessionId` is always set
 * when the mutation routed into `ONGOING_SESSION_DATA`, the guard only
 * satisfies the type system.
 */
function recordLiveSessionEdit(sessionId: DrinkingSessionId | undefined): void {
  if (sessionId) {
    markLiveSessionEdited(sessionId);
  }
  scheduleLiveSessionPersist();
}

/**
 * (Re)arm the debounced live-session persist. The caller has already updated
 * `ONGOING_SESSION_DATA` synchronously (instant UI); this only schedules the
 * server write, coalescing a burst of taps into one `UPDATE_SESSION`. The flush
 * runs behind `InteractionManager` so the queue/serialization work never lands
 * on a touch frame.
 */
function scheduleLiveSessionPersist(): void {
  // A persist scheduled now supersedes a slow re-arm still waiting its turn.
  cancelLiveFlushCooldown();
  if (liveSessionPersistTimer) {
    clearTimeout(liveSessionPersistTimer);
  }
  liveSessionPersistTimer = setTimeout(() => {
    liveSessionPersistTimer = null;
    let ranSynchronously = false;
    const interaction = InteractionManager.runAfterInteractions(() => {
      ranSynchronously = true;
      liveSessionPersistInteraction = null;
      flushLiveSessionPersist();
    });
    // Store the handle only if the task is still pending. Some environments
    // (tests mock InteractionManager this way) run the task synchronously
    // inside runAfterInteractions; storing the handle then would resurrect a
    // completed task as pending-forever and wedge `hasPendingLiveSessionPersist`.
    if (!ranSynchronously) {
      liveSessionPersistInteraction = interaction;
    }
  }, LIVE_SESSION_PERSIST_DEBOUNCE_MS);
}

/**
 * Whether the buffered live session holds edits the server has not
 * acknowledged, which make the buffer newer than any snapshot. The exact
 * answer is in the queue itself: a write to the session waiting, in flight, or
 * answered but not applied yet. On the snapshot path the edits may not have
 * reached the queue yet, so the pending debounced persist (in memory) and the
 * persisted sync stamps (across restarts) count too.
 */
function hasUnacknowledgedLocalEdits(session: DrinkingSession): boolean {
  if (!session.id) {
    return false;
  }
  if (hasPendingSessionWrite(session.id)) {
    return true;
  }
  if (shouldUseSessionOps(session)) {
    return false;
  }
  return (
    hasPendingLiveSessionPersist() || hasUnsyncedLiveSessionEdits(session.id)
  );
}

/**
 * Whether the current full snapshot predates this device's newest
 * acknowledged write to `sessionId`. Such a snapshot was queued or persisted
 * before that write landed (an `app/open` that sat in the offline queue ahead
 * of the session's writes, a copy hydrated from disk), so what it says about
 * the session is older than what the server already holds. A snapshot whose
 * age is unknown counts as older, until the next full snapshot stamps one.
 */
function isSnapshotOlderThanAck(
  sessionId: DrinkingSessionId,
  snapshotUpdateID: number | undefined,
): boolean {
  const acked = sessionWriteAcks?.[sessionId];
  if (typeof acked !== 'number') {
    return false;
  }
  return snapshotUpdateID === undefined || snapshotUpdateID < acked;
}

/**
 * Drop the acks a fresh full snapshot has caught up with: once the snapshot is
 * at or past a session's acknowledged write, the ack has nothing left to
 * protect. The buffered session keeps its ack until it ends, since its next
 * write is always ahead of the snapshot in hand.
 */
function pruneSessionWriteAcks(snapshotUpdateID: number | undefined): void {
  if (snapshotUpdateID === undefined || !sessionWriteAcks) {
    return;
  }
  const stale: Record<DrinkingSessionId, null> = {};
  Object.entries(sessionWriteAcks).forEach(([sessionId, acked]) => {
    if (sessionId !== ongoingSessionData?.id && acked <= snapshotUpdateID) {
      stale[sessionId] = null;
    }
  });
  if (Object.keys(stale).length === 0) {
    return;
  }
  Onyx.merge(ONYXKEYS.SESSION_WRITE_ACKS, stale);
}

/**
 * The session the snapshot has as running that may go into the live buffer when
 * no other is in it: the newest one, or `undefined` when there is none or it
 * has to wait. A shared one can be over for the user while the snapshot still
 * lists it as running (`isSharedSessionOver`), and doesn't count.
 */
function getSessionToTakeUp(
  sessions: DrinkingSessionList,
  snapshotUpdateID: number | undefined,
): (DrinkingSession & {id: DrinkingSessionId}) | undefined {
  const running = pickBy(
    sessions,
    (session, sessionId) => session?.ongoing && !isSharedSessionOver(sessionId),
  );
  const id = DSUtils.getOngoingSessionId(running);
  if (!id || isSnapshotOlderThanAck(id, snapshotUpdateID)) {
    return undefined;
  }
  // A session this device is still writing to, with nothing of it in the
  // buffer, was just ended, deleted or saved from the edit flow here. The ack
  // check above can't see that write yet (its ack lands only once the queue
  // drains), so a snapshot that still calls the session ongoing may simply
  // predate it (Kiroku#1917, #1918). Wait for the write to settle: its answer
  // stamps the ack, and the check above then decides.
  if (!canBecomeLive(id)) {
    return undefined;
  }
  return {...running[id], id};
}

/**
 * Reconcile the live editing buffer (`ONGOING_SESSION_DATA`) with the cached
 * snapshot, after the snapshot changed.
 *
 * The buffer is the source of truth for its own session. A snapshot may only
 * override it when it is provably at least as new as the last write the
 * server acknowledged for that session: `snapshotUpdateID`, the server update
 * the current full snapshot was taken at, against the session's entry in
 * `SESSION_WRITE_ACKS`. Both are server-issued and monotonic, so the check is
 * exact, and both are persisted, so it holds across restarts. When the
 * snapshot passes it:
 *
 * - the buffered session is still ongoing on the server: adopt the server
 *   copy (cross-device drinks; the buffer holds nothing the server lacks),
 * - it is finished or gone on the server: resume the session kept separate from
 *   it, if it was a shared one, and otherwise the one a buffer without a session
 *   would get (below). Clear the buffer if there is none,
 * - there is no buffered session: resume the newest ongoing session the
 *   server lists, unless the snapshot predates this device's own finalize or
 *   discard of it, or that write has not been acknowledged yet.
 *
 * One thing is taken from an older snapshot as well: that the buffered session
 * was ended (`clearLiveBufferOfEndedSession`).
 *
 * The buffer never switches to a different session while its own is running. A
 * second session the server still flags ongoing stays in the snapshot for the
 * calendar to show and is finished from there (`DrinkingSessionOverview`).
 * Before this rule the first ongoing key in the snapshot, the older session,
 * was adopted over whatever the buffer held, and a stale copy of a live
 * session could replace the buffer's drinks or clear it while the server
 * still held it as ongoing.
 */
async function syncLocalLiveSessionData(
  drinkingSessionData: DrinkingSessionList | undefined | null,
  snapshotUpdateID?: number,
): Promise<void> {
  // No snapshot at all means it simply has not hydrated/loaded yet (cold start,
  // or offline before `app/open` ever ran). That transient must never touch the
  // buffer: clearing it here used to wipe an offline live session's persisted
  // drinks on every cold boot, before the real snapshot arrived. The same goes
  // for the sync stamps and the write acks: until they hydrate we can't tell
  // whether the buffer holds un-acknowledged edits, so no decision is safe.
  if (
    !drinkingSessionData ||
    !ongoingSessionSyncLoaded ||
    !sessionWriteAcksLoaded
  ) {
    return;
  }
  pruneSessionWriteAcks(snapshotUpdateID);

  const buffered =
    ongoingSessionData?.ongoing && ongoingSessionData.id
      ? ongoingSessionData
      : undefined;
  if (buffered?.id) {
    const bufferedId = buffered.id;
    if (hasUnacknowledgedLocalEdits(buffered)) {
      return;
    }
    if (isSnapshotOlderThanAck(bufferedId, snapshotUpdateID)) {
      return;
    }
    const serverCopy = drinkingSessionData[bufferedId];
    if (!serverCopy || serverCopy.ongoing !== true) {
      // Finished or deleted elsewhere: another device, the auto-close sweep.
      if (isSharedSessionId(bufferedId)) {
        closeLiveSharedSession(bufferedId, drinkingSessionData);
        return;
      }
      endedElsewhereId = bufferedId;
      // In the same write: the caller comes back only when the snapshot changes
      // again, so a session left for later would stay out of sight until then.
      const next = getSessionToTakeUp(drinkingSessionData, snapshotUpdateID);
      if (next) {
        await adoptLiveSession(next, next.id);
        return;
      }
      Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null);
      return;
    }
    await updateLocalData(
      ONYXKEYS.ONGOING_SESSION_DATA,
      serverCopy,
      bufferedId,
    );
    return;
  }

  const next = getSessionToTakeUp(drinkingSessionData, snapshotUpdateID);
  if (next) {
    await updateLocalData(ONYXKEYS.ONGOING_SESSION_DATA, next, next.id);
  }
}

/** What this device holds of a shared session, for an op on it. */
type SharedSessionCopies = {
  /** The signed-in user */
  userID: UserID;

  /** The whole shared session. Absent for someone who isn't in it any more. */
  shared: SharedSession | undefined;

  /** The user's stored copy: their history */
  stored: DrinkingSession | undefined;

  /** The user's copy in the live buffer, when it holds this session */
  live: DrinkingSession | undefined;
};

/**
 * Every copy of a shared session on this device, for `SharedSessionOps`: an op
 * there changes the shared session and the user's own copies of it together.
 * `undefined` when nobody is signed in.
 */
function getSharedSessionCopies(
  sessionId: DrinkingSessionId,
): SharedSessionCopies | undefined {
  const userID = getFirebaseAuth().currentUser?.uid;
  if (!userID) {
    return undefined;
  }
  const shared = getHeldSharedSession(sessionId);
  const isBuffered =
    DSUtils.getDrinkingSessionOnyxKey(sessionId) ===
    ONYXKEYS.ONGOING_SESSION_DATA;
  return {
    userID,
    // Without its members it isn't the session but a stray patch of it.
    shared: shared?.members ? shared : undefined,
    stored: cachedSessions?.[userID]?.[sessionId],
    // From the cache a tap writes to at once, so two quick ones build on each
    // other.
    live: isBuffered ? DSUtils.getDrinkingSessionData(sessionId) : undefined,
  };
}

/**
 * Whether the user may still log `amount` of a drink in `session`, by the same
 * limit a drink of their own is held to (`DSUtils.modifySessionEntries`).
 */
function hasRoomForDrink(
  session: DrinkingSession | undefined,
  drinkKey: DrinkKey,
  amount: number,
): boolean {
  const drinksToUnits = preferences?.drinks_to_units;
  const units = drinksToUnits?.[drinkKey];
  return (
    !!drinksToUnits &&
    !!units &&
    amount > 0 &&
    amount * units <=
      DSUtils.calculateAvailableUnits(
        session && withDrinksFromOthers(session),
        drinksToUnits,
      )
  );
}

/**
 * Whether drinks that are in the session already can become the user's too,
 * by the same limit. One of a type the user counts as nothing always can.
 */
function hasRoomForEntries(
  session: DrinkingSession | undefined,
  entries: SessionEntry[],
): boolean {
  const drinksToUnits = preferences?.drinks_to_units;
  return (
    !drinksToUnits ||
    sumEntryUnits(entries, drinksToUnits) <=
      DSUtils.calculateAvailableUnits(session, drinksToUnits)
  );
}

/**
 * Send now a save of `sessionId` that is still waiting on its debounce, and
 * say whether any write to the session is still on its way to the server.
 *
 * Joining a shared session calls this first (W6a, RFC decision 22), then lets
 * the request queue deliver what is left (`SharedSessionJoin`). Moving the
 * solo session in takes the drinks the server holds at that moment, so a
 * drink still in the queue would be left behind and then refused against a
 * session that is gone. Keeping it separate needs this less, but an op of the
 * solo session that settles after the switch would roll back or rebase into
 * the buffer, which by then holds the shared session.
 */
function sendPendingLiveSessionSave(sessionId: DrinkingSessionId): boolean {
  if (ongoingSessionData?.id === sessionId && hasPendingLiveSessionPersist()) {
    cancelLiveSessionPersist();
    flushLiveSessionPersist();
  }
  return hasPendingSessionWrite(sessionId);
}

/**
 * Make `session` the live buffer's session, in place of whatever it held.
 * For a shared session the user has just joined (W6a): opening it is their
 * own choice, unlike the sync rule above, which never switches the buffer away
 * from a session that is running. For the way back, to the session they kept
 * separate (`clearLiveBufferOf`). And for the one that runs instead of a session
 * ended elsewhere. Everything here is so the next sync keeps it:
 *
 * - The module copy the sync reads is replaced at once, so a sync that runs
 *   before the Onyx callback lands already sees the new session and neither
 *   puts the old one back nor clears the buffer for the old one's sake.
 * - With `acknowledgedUpdateID` (the server update the join was answered
 *   at), the session's write ack is stamped, so a snapshot taken before the
 *   join, such as an `app/open` still in flight, can't clear the buffer for
 *   not listing the session yet. Every op on the session stamps it anyway.
 * - The previous session's sync stamps are dropped, since they name that
 *   session. Its writes stay in the queue and go out as usual (see
 *   `sendPendingLiveSessionSave`); a save still on its debounce is sent first.
 */
async function adoptLiveSession(
  session: DrinkingSession,
  sessionId: DrinkingSessionId,
  acknowledgedUpdateID?: number,
): Promise<void> {
  const previousId = ongoingSessionData?.id;
  if (previousId && previousId !== sessionId) {
    if (hasPendingLiveSessionPersist()) {
      cancelLiveSessionPersist();
      flushLiveSessionPersist();
    }
    clearLiveSessionSyncState();
  }
  if (
    acknowledgedUpdateID !== undefined &&
    acknowledgedUpdateID > (sessionWriteAcks?.[sessionId] ?? 0)
  ) {
    sessionWriteAcks = {...sessionWriteAcks, [sessionId]: acknowledgedUpdateID};
    Onyx.merge(ONYXKEYS.SESSION_WRITE_ACKS, {
      [sessionId]: acknowledgedUpdateID,
    });
  }
  const buffered: DrinkingSession = {...session, id: sessionId};
  ongoingSessionData = buffered;
  await updateLocalData(ONYXKEYS.ONGOING_SESSION_DATA, buffered, sessionId);
}

/** The session `clearLiveBufferOf` last put in place of a shared one. */
let resumedSessionId: DrinkingSessionId | undefined;

/**
 * Put back a live session taken out of the buffer a moment ago, unless the user
 * has started another one meanwhile. One that only took its place gives it back.
 */
function restoreLiveSession(
  session: DrinkingSession,
  sessionId: DrinkingSessionId,
): void {
  if (
    ongoingSessionData?.ongoing &&
    ongoingSessionData.id !== resumedSessionId
  ) {
    return;
  }
  adoptLiveSession(session, sessionId);
}

/**
 * Whether new sessions are written as Sessions v2 (`schema_version: 2`,
 * `visibility`, drinks as `entries`). Behind a flag until the backfill has run
 * and the server accepts schema 2 (Kiroku#1664).
 */
function shouldWriteSchemaV2(): boolean {
  return FeatureFlags.isEnabled('SESSIONS_V2_SCHEMA');
}

/**
 * The Sessions v2 meta a new session starts with (RFC §4.2): the schema
 * marker and the user's default visibility, `friends` unless they chose
 * otherwise (feed spec 4.4). Applied only when the flag is on. Without it the
 * session goes out with no visibility, and the server applies the same
 * default.
 *
 * It starts without a `name`. The default name is worked out wherever the
 * session is shown (`getSessionDisplayName`, RFC §9), and `name` holds only
 * what the user typed.
 */
function withSchemaV2Meta(session: DrinkingSession): DrinkingSession {
  if (!shouldWriteSchemaV2()) {
    return session;
  }
  return {
    ...session,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    visibility: getDefaultSessionVisibility(preferences),
  };
}

/** Where a drink logged on this device comes from (RFC §4.3 `source`). */
function getEntrySource(): SessionEntrySource {
  return getPlatform() === CONST.PLATFORM.WEB
    ? CONST.SESSION.ENTRY_SOURCE.WEB
    : CONST.SESSION.ENTRY_SOURCE.PHONE;
}

/**
 * Whether this session's writes go out as ops (Sessions v2 RFC §5.6) rather
 * than as whole-session upserts.
 *
 * Both conditions are load-bearing. The flag is the kill switch: turning it
 * off has to put every write back on the snapshot path, so that path stays in
 * place until the flag goes away for good. And a LEGACY session never goes
 * through ops even with the flag on: its drinks live in `drinks` buckets,
 * which have no entry ids for an op to name, and the server refuses an op
 * against one. Such a session keeps writing whole until the W1 backfill
 * converts it.
 */
function shouldUseSessionOps(
  session: DrinkingSession | undefined | null,
): boolean {
  return (
    FeatureFlags.isEnabled('SESSION_OPS') &&
    !!session &&
    isSchemaV2Session(session)
  );
}

/**
 * Whether `sessionId` names a shared session (RFC §4.5): the signed-in user's
 * stored copy is a projection (`shared: true`), the live buffer says so, or
 * this device holds the whole shared document. Read regardless of the
 * `SHARED_SESSIONS` flag: what a shared session refuses is the server's rule,
 * and a session shared while the flag was on stays shared after it goes off.
 */
function isSharedSessionId(sessionId: DrinkingSessionId | undefined): boolean {
  if (!sessionId) {
    return false;
  }
  const uid = getFirebaseAuth().currentUser?.uid;
  const stored = uid ? cachedSessions?.[uid]?.[sessionId] : undefined;
  const buffered =
    ongoingSessionData?.id === sessionId ? ongoingSessionData : undefined;
  return (
    isSharedSession(stored) ||
    isSharedSession(buffered) ||
    !!getHeldSharedSession(sessionId)
  );
}

/**
 * Whether the signed-in user is the admin of the shared session `sessionId`,
 * judged by the whole document. `undefined` when this device doesn't hold the
 * document, so it can't tell: a projection doesn't carry the admin.
 */
function isSharedSessionAdmin(
  sessionId: DrinkingSessionId,
): boolean | undefined {
  const shared = getHeldSharedSession(sessionId);
  // A document without its members (a lone `join_code` patch) can't say.
  if (!shared?.members) {
    return undefined;
  }
  return isSessionAdmin(shared, getFirebaseAuth().currentUser?.uid);
}

/**
 * Whether a change a shared session refuses stops before it touches anything.
 * Its name, times and timezone are the admin's to change; moving it to another
 * day is nobody's, since that rewrites everyone's drinks. The screens offer
 * none of what isn't the user's; this keeps a stray caller from showing the
 * change locally only to lose it when the server says no.
 */
function isRefusedOnSharedSession(
  sessionId: DrinkingSessionId | undefined,
  change: 'rename' | 'times' | 'timezone' | 'date',
): boolean {
  if (!sessionId || !isSharedSessionId(sessionId)) {
    return false;
  }
  if (
    change !== 'date' &&
    isSharedSessionsEnabled() &&
    isSharedSessionAdmin(sessionId)
  ) {
    return false;
  }
  Log.warn('[DrinkingSession] Not changing a shared session', {
    sessionId,
    change,
  });
  return true;
}

/**
 * Turns an op's patch into the Onyx update that applies it. Each target key
 * has its own applier because a session sits at the root of the live editing
 * buffer but under `{uid: {sessionId: ...}}` in the cached snapshot.
 */
type PatchApplier = (patch: SessionPatch) => OnyxUpdate;

/** Applier for the live editing buffer. */
function liveBufferApplier(): PatchApplier {
  return patch => ({
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.ONGOING_SESSION_DATA,
    value: patch,
  });
}

/** Applier for the cached snapshot of one user's session. */
function cachedSessionApplier(
  uid: UserID,
  sessionId: DrinkingSessionId,
): PatchApplier {
  return patch => ({
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
    value: {[uid]: {[sessionId]: patch}},
  });
}

/** Applier for a whole shared session. */
function sharedSessionApplier(sessionId: DrinkingSessionId): PatchApplier {
  return patch => ({
    onyxMethod: Onyx.METHOD.MERGE,
    key: `${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`,
    value: patch,
  });
}

/** The ops whose patch is the same in the shared session as in a copy of it. */
const SHARED_META_OPS: ReadonlySet<string> = new Set([
  CONST.SESSION_OP.TYPE.RENAME,
  CONST.SESSION_OP.TYPE.SET_TIMES,
]);

/**
 * What an op changes in the whole shared session, next to the user's own copy,
 * and what undoes it. `undefined` when it changes nothing there, or this device
 * doesn't hold it.
 */
function getSharedMetaChange(
  op: PendingSessionOp,
  sessionId: DrinkingSessionId,
): Pick<PendingSessionOp, 'patch' | 'undo'> | undefined {
  const shared = getHeldSharedSession(sessionId);
  if (!shared?.members || !SHARED_META_OPS.has(op.type)) {
    return undefined;
  }
  const current = shared as Record<string, unknown>;
  const undo = Object.fromEntries(
    Object.keys(op.patch).map(field => [field, current[field] ?? null]),
  );
  return {patch: op.patch, undo};
}

/** What a refused op of a solo session does besides undoing its own change. */
type OpRefusal = {
  /** What to tell the user */
  error: ErrorKey;

  /** What goes back with every undo (`getStoredUndoBase`) */
  undoBase?: SessionPatch;

  /** What a refused `start` of a new session does, which says nothing of it */
  startUndo?: OnyxUpdate;
};

/**
 * What the undo of a change to a stored session puts back besides the change.
 * The user may have deleted the session since, and then the undo is all there
 * is of it until the delete is answered. Without a start, the calendar can't
 * place it and throws.
 */
function getStoredUndoBase(session: DrinkingSession): SessionPatch {
  return {start_time: session.start_time};
}

/**
 * Send a list of ops, each with its own optimistic and failure data (RFC
 * §5.3). `API.write` puts every op in the persisted queue synchronously, so an
 * app killed mid-session leaves its ops queued and they drain on the next
 * launch. That is what replaces the debounced whole-session persist: a burst
 * of taps coalesces in the queue's conflict resolver
 * (`SessionOps.coalesceWithLatestSessionOp`) rather than behind a timer, and
 * nothing has to remember that the local buffer holds edits the server has
 * never seen.
 *
 * One op's rejection rolls back only that op's change: the ops of a save are
 * independent, so a refused `add_entry` must not undo the note that saved
 * alongside it.
 *
 * With `refusal` the user is told when the server refuses one. Never for a
 * drink logged, changed or removed in a live session. A shared session has a
 * notice of its own (`SessionOpRejections`).
 */
function sendSessionOps(
  ops: PendingSessionOp[],
  sessionId: DrinkingSessionId,
  apply: PatchApplier,
  refusal?: OpRefusal,
): void {
  // A shared session takes fewer ops than a solo one, and refuses the rest
  // (`adaptOpsForSharedSession`). Adapting here covers every way in: a save,
  // the live screen's own meta edits, a whole-day shift of a past session.
  const isShared = isSharedSessionId(sessionId);
  const sendable = isShared
    ? adaptOpsForSharedSession(
        ops,
        isSharedSessionAdmin(sessionId),
        isSharedSessionsEnabled(),
      )
    : ops;
  sendable.forEach(op => {
    const sharedChange = isShared
      ? getSharedMetaChange(op, sessionId)
      : undefined;
    // Every op's acknowledgement stamps the session's write ack (see
    // `sessionWriteAckData`), so a snapshot older than this op can be told
    // apart from one that already reflects it.
    const onyxData: OnyxData = {
      successData: [sessionWriteAckData(sessionId)],
    };
    // A read answered while the op is pending gets the op's patch put back on
    // top of it (`Request.rebaseData`). Only the op's own fields: a whole-session
    // replace here would bring back a value a rejected sibling op rolled back,
    // and wipe entries other members added to a shared session since.
    if (Object.keys(op.patch).length > 0) {
      const patches = [apply(op.patch)];
      if (sharedChange) {
        patches.push(sharedSessionApplier(sessionId)(sharedChange.patch));
      }
      onyxData.optimisticData = patches;
      onyxData.rebaseData = patches;
    }
    if (Object.keys(op.undo).length > 0) {
      // Not the start of a shared session: its host may have moved it since.
      const undoBase = isShared ? undefined : refusal?.undoBase;
      onyxData.failureData = [apply({...undoBase, ...op.undo})];
      if (sharedChange) {
        onyxData.failureData.push(
          sharedSessionApplier(sessionId)(sharedChange.undo),
        );
      }
    }
    if (refusal && !isShared) {
      onyxData.refusalError = refusal.error;
      if (refusal.startUndo && op.type === CONST.SESSION_OP.TYPE.START) {
        onyxData.failureData = [refusal.startUndo];
      }
    }
    sendSessionOp({sessionId, type: op.type, payload: op.payload}, onyxData);
  });
}

/**
 * Send one meta op for a LIVE session, if this session writes through ops.
 * Returns whether it did, so the caller can fall through to the snapshot path
 * when it did not.
 */
function sendLiveMetaOp(
  session: DrinkingSession | undefined,
  op: PendingSessionOp,
): boolean {
  if (!session?.id || !shouldUseSessionOps(session)) {
    return false;
  }
  sendSessionOps([op], session.id, liveBufferApplier(), {
    error: ERRORS.SESSION.CHANGE_FAILED,
  });
  return true;
}

/**
 * Send the ops for the difference between two versions of a LIVE session.
 * Returns whether it did, so the caller can fall through to the snapshot path.
 */
function sendLiveSessionDiff(
  stored: DrinkingSession,
  edited: DrinkingSession,
  options: SessionDiffOptions,
): boolean {
  if (!stored.id || !shouldUseSessionOps(stored)) {
    return false;
  }
  const {id} = stored;
  // One by one, in order: a drink that moves along with the date is still a
  // drink of a live session, and its refusal stays quiet.
  buildSessionDiffOps(stored, edited, options).forEach(op =>
    sendSessionOps(
      [op],
      id,
      liveBufferApplier(),
      op.patch.entries ? undefined : {error: ERRORS.SESSION.CHANGE_FAILED},
    ),
  );
  return true;
}

/** The writes that change a session's own state, all keyed by `sessionId`. */
const SESSION_STATE_WRITE_COMMANDS: ReadonlySet<string> = new Set([
  WRITE_COMMANDS.UPDATE_SESSION,
  WRITE_COMMANDS.DELETE_SESSION,
  WRITE_COMMANDS.SESSION_OP,
]);

/**
 * Whether this device has a write to `sessionId` the server has not
 * acknowledged yet: a session upsert, delete or op waiting in the persisted
 * queue or in flight, or one whose answer has arrived but whose success data
 * (the write ack) still waits for the queue to drain.
 *
 * It reads the queue itself rather than a flag set alongside each write, so
 * it is exact and needs no cleanup: a write leaves the queue however it ends,
 * delivered, rejected or dropped. The queue is persisted, so the answer
 * survives a restart.
 */
function hasPendingSessionWrite(sessionId: DrinkingSessionId): boolean {
  const isQueued = queuedOrInFlightRequests().some(
    request =>
      SESSION_STATE_WRITE_COMMANDS.has(request.command) &&
      (request.data as {sessionId?: string} | undefined)?.sessionId ===
        sessionId,
  );
  if (isQueued) {
    return true;
  }
  return QueuedOnyxUpdates.hasQueuedUpdate(
    update =>
      update.key === ONYXKEYS.SESSION_WRITE_ACKS &&
      !!update.value &&
      typeof update.value === 'object' &&
      Object.prototype.hasOwnProperty.call(update.value, sessionId),
  );
}

/**
 * Whether this device has a `command` request for `sessionId` waiting in the
 * persisted queue or being sent right now.
 */
function hasQueuedSessionRequest(
  sessionId: DrinkingSessionId,
  command: string,
): boolean {
  return queuedOrInFlightRequests().some(
    request =>
      request.command === command &&
      (request.data as {sessionId?: string} | undefined)?.sessionId ===
        sessionId,
  );
}

/** The persisted queue, with the request being sent right now in front. */
function queuedOrInFlightRequests() {
  // The request being sent right now has left the queue but is not
  // acknowledged either, so it counts.
  const inFlight = PersistedRequests.getOngoingRequest();
  return inFlight
    ? [inFlight, ...PersistedRequests.getAll()]
    : PersistedRequests.getAll();
}

/**
 * Send a session again once a photo of it is stored on the server, when a
 * whole-session write may have been built without it.
 *
 * Such a write (`UPDATE_SESSION`) replaces the stored session, photos
 * included, and takes its photos from the cached snapshot when it is built. One
 * built before the photo reached the snapshot, but delivered after the server
 * stored the photo, wipes it. A write queued behind it carries the photo back:
 *
 * - a live session on the snapshot path persists again, which covers a flush
 *   in flight and one still waiting on its debounce;
 * - an ended session is sent again from the snapshot, only when a write for it
 *   is still queued or being sent.
 *
 * An op-path session never writes whole, so it has nothing to repair.
 */
function resyncSessionAfterPhotoUpload(sessionId: DrinkingSessionId): void {
  const buffered = ongoingSessionData;
  if (buffered?.ongoing && buffered.id === sessionId) {
    if (!shouldUseSessionOps(buffered)) {
      scheduleLiveSessionPersist();
    }
    return;
  }
  if (!hasQueuedSessionRequest(sessionId, WRITE_COMMANDS.UPDATE_SESSION)) {
    return;
  }
  const userID = getFirebaseAuth().currentUser?.uid;
  const stored = userID ? cachedSessions?.[userID]?.[sessionId] : undefined;
  if (!userID || !stored || stored.ongoing) {
    return;
  }
  const session = withCachedPhotos(userID, sessionId, stored);
  API.write(
    WRITE_COMMANDS.UPDATE_SESSION,
    {
      sessionId,
      session,
      sessionIsLive: false,
    },
    // The write it follows may be answered first and take its rebase data along.
    {rebaseData: cachedSessionReplace(userID, sessionId, session)},
  );
}

/** Start a live drinking session
 *
 * Assume that if a session is ongoing, it is a live session and its data is stored in the local database.
 *
 * @param user User object
 * @param openedFrom What the user started it with (`withOpenedFrom`)
 * @returns Id of the session that is live now: the new one, or the one kept
 * separate when that goes on instead.
 *  */
async function startLiveDrinkingSession(
  user: User | null,
  timezone: SelectedTimezone | undefined,
  openedFrom: SessionOpenedFrom,
): Promise<DrinkingSessionId> {
  if (!user) {
    throw new Error('Failed to start a live session: User is null');
  }

  // The live session can only be a shared one they are leaving. If they kept
  // another separate, that's the one to go on with: starting a new one would
  // make the server close it.
  const leavingId = ongoingSessionData?.id;
  if (
    leavingId &&
    isPendingRemoval(getHeldSharedSession(leavingId), user.uid)
  ) {
    const next = getSessionToResume(leavingId);
    if (next && canBecomeLive(next.id)) {
      await clearLiveBufferOf(leavingId);
      return next.id;
    }
  }

  const newSessionId = generatePushID();

  // The user is not in an active session
  const newSessionData: DrinkingSession = withOpenedFrom(
    withSchemaV2Meta(
      DSUtils.getEmptySession({
        id: newSessionId,
        type: CONST.SESSION.TYPES.LIVE,
        timezone,
        ongoing: true,
      }),
    ),
    openedFrom,
  );

  // Fresh session, fresh sync stamps: any leftover marker from a previous
  // (crashed/stale) session must not shadow this one's edits. Harmless on the
  // op path, which keeps no stamps, and required when the flag is off.
  clearLiveSessionSyncState();

  if (shouldUseSessionOps(newSessionData)) {
    // One `start` op carries the whole of a new session's meta, and the server
    // creates it, claims the live `user_status` slot and lowers the
    // earliest-session floor in one multi-path update.
    sendSessionOps(
      buildSessionDiffOps(undefined, newSessionData),
      newSessionId,
      cachedSessionApplier(user.uid, newSessionId),
      // Nothing is taken back: the session stays, with the drinks in it. It is
      // only noted that the server doesn't know it.
      {
        error: ERRORS.SESSION.START_FAILED,
        startUndo: {
          onyxMethod: Onyx.METHOD.SET,
          key: ONYXKEYS.REFUSED_LIVE_SESSION,
          value: newSessionId,
        },
      },
    );
    // The `start` op carries no patch of its own (the server writes the
    // session), so the cached snapshot gets its optimistic copy here, the same
    // one the snapshot path writes.
    Onyx.update(
      sessionUpsertOptimisticData(user.uid, newSessionId, newSessionData),
    );
  } else {
    // The create is this session's first write, so it is stamped like a flush:
    // enqueued now, synced once the server answers. Until the answer arrives
    // the session reads as un-synced, so a full snapshot that predates the
    // create (one queued ahead of it while offline) cannot clear the session
    // before its first drink, which used to leave no marker at all.
    const startedAt = Date.now();
    ongoingSessionSync = {
      sessionId: newSessionId,
      editedAt: startedAt,
      enqueuedAt: startedAt,
    };
    Onyx.set(ONYXKEYS.ONGOING_SESSION_SYNC, ongoingSessionSync);
    // The server upserts the session and, because `sessionIsLive`, mirrors it into
    // the user's live status (`user_status`). Live sessions start at "now", so the
    // strict-improvement floor only moves when the user has no earlier session;
    // `sessionUpsertOptimisticData` handles that optimistically.
    API.write(
      WRITE_COMMANDS.UPDATE_SESSION,
      {sessionId: newSessionId, session: newSessionData, sessionIsLive: true},
      {
        optimisticData: sessionUpsertOptimisticData(
          user.uid,
          newSessionId,
          newSessionData,
        ),
        successData: [
          {
            onyxMethod: Onyx.METHOD.MERGE,
            key: ONYXKEYS.ONGOING_SESSION_SYNC,
            value: {syncedAt: startedAt},
          },
          sessionWriteAckData(newSessionId),
        ],
        // A dropped create (a deterministic rejection) re-opens the "never
        // reached the queue" state, so the resume logic re-sends the session
        // as a full live flush, on the same drop cooldown as any other flush.
        failureData: [
          {
            onyxMethod: Onyx.METHOD.MERGE,
            key: ONYXKEYS.ONGOING_SESSION_SYNC,
            value: {enqueuedAt: null, flushDropCount: 1},
          },
        ],
      },
    );
  }

  LoggingFlow.opened(newSessionId, 'live');

  // Seed the synchronous cache so a tap fired before the Onyx.connect callback
  // lands still composes on the new session instead of an empty base.
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, newSessionData);
  await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, newSessionData);
  return newSessionId;
}

/** Save final drinking session data to the database
 *
 * @param db Firebase Database object
 * @param string userID User ID
 * @param newSessionData Data to save the new drinking session with
 * @param sesisonKey ID of the session to edit (can be null in case of finishing the session)
 * @returnsPromise void.
 *  */
/**
 * Save a session by sending the ops for what actually changed, instead of one
 * whole-session upsert (RFC §5.6).
 *
 * The baseline is the cached snapshot, which is what the server last told us
 * this session looks like.
 *
 * - A **live** session is diffed on its META only, plus `end`. Every entry
 *   change was already sent as its own op while the session ran, so diffing
 *   entries again against a snapshot that may lag the queue would resend ops
 *   that already landed. Meta ops are absolute, so a redundant one is
 *   harmless.
 * - An **edit** session is diffed in full, entries included: its mutations
 *   stayed local until this moment, so the snapshot is an exact baseline and
 *   nothing about it can lag.
 * - A session the server has never seen (a new session from the edit flow)
 *   becomes one `start` carrying all of its meta plus an `add_entry` per
 *   drink. `start` stamps `ongoing` from the session's own type, so an edit
 *   session arrives closed and needs no `end`.
 */
function saveSessionThroughOps(
  userID: UserID,
  newSessionData: DrinkingSession,
  sessionKey: DrinkingSessionId,
  sessionIsLive: boolean,
): void {
  const stored = cachedSessions?.[userID]?.[sessionKey];
  const ops = buildSessionDiffOps(stored, newSessionData, {
    shouldIncludeEntries: !sessionIsLive,
  });
  // A live session's `end` only fires when the snapshot still says the session
  // is ongoing. When the snapshot lags (its `ongoing` is already false, or the
  // session is missing from it), the diff would drop the close, so add it.
  if (sessionIsLive && !ops.some(op => op.type === CONST.SESSION_OP.TYPE.END)) {
    ops.push({
      type: CONST.SESSION_OP.TYPE.END,
      payload: {end_time: newSessionData.end_time},
      patch: {ongoing: false, end_time: newSessionData.end_time},
      // Not stored, it is still the session the user was in.
      undo: stored
        ? {ongoing: stored.ongoing ?? null, end_time: stored.end_time}
        : {ongoing: true},
    });
  }
  sendSessionOps(ops, sessionKey, cachedSessionApplier(userID, sessionKey), {
    error: ERRORS.SESSION.SAVE_FAILED,
    undoBase: getStoredUndoBase(stored ?? newSessionData),
    startUndo: sessionIsLive
      ? undefined
      : cachedSessionPatch(userID, sessionKey, null),
  });
  // The ops' own patches cover what each of them changed; this puts the whole
  // saved session in the cached snapshot at once, so the summary screen the
  // user lands on reads the session rather than waiting for the round trips.
  // That copy replaces the stored one, so it keeps the stored `shared` mark:
  // the server sets it on promotion, and a live buffer filled before then
  // doesn't carry it. Without it the summary would offer what a shared session
  // refuses.
  const saved: DrinkingSession = isSharedSession(stored)
    ? {...newSessionData, shared: true}
    : newSessionData;
  // One more drink from someone's round can land between reading the stored copy
  // and this write. Merged into what is there, the saved session keeps it, and
  // nothing removed lingers: these sessions only take out drinks by a tombstone.
  const isOpenToOthers =
    isJoinedSessionsEnabled() &&
    (takesDrinksFromOthers(stored) || takesDrinksFromOthers(saved));
  Onyx.update(
    isOpenToOthers
      ? sessionUpsertOptimisticData(userID, sessionKey, saved)
      : sessionFinalizeOptimisticData(userID, sessionKey, saved),
  );
}

async function saveDrinkingSessionData(
  userID: string,
  newSessionData: DrinkingSession,
  sessionKey: string,
  onyxKey: OnyxKey,
  sessionIsLive?: boolean,
): Promise<void> {
  LoggingFlow.finished(sessionKey, 'saved');

  // This finalize carries the full session and must be the deterministic last
  // writer for it. Cancel any pending debounced live persist, and synchronously
  // drop the cached ongoing copy so a stray tap whose handler runs in this same
  // tick can't re-route into ONGOING_SESSION_DATA and re-create the session.
  // The sync stamps go too: this request carries every local edit itself.
  if (sessionIsLive) {
    cancelLiveSessionPersist();
    DSUtils.clearOngoingSessionCache();
    clearLiveSessionSyncState();
  }

  // The session comes from an editing buffer, which never holds the photos
  // added or removed while it was open. Both paths below put this copy in the
  // cached snapshot, and the snapshot path also sends it as the whole session.
  const sessionData = withCachedPhotos(
    userID,
    sessionKey,
    withDrinksFromOthers(newSessionData, sessionKey, !sessionIsLive),
  );

  if (shouldUseSessionOps(sessionData)) {
    saveSessionThroughOps(userID, sessionData, sessionKey, !!sessionIsLive);
    if (sessionIsLive && isSharedSessionId(sessionKey)) {
      // The host has ended it, and may have another one running beside it.
      await clearLiveBufferOf(sessionKey);
      return;
    }
    await Onyx.set(onyxKey, null);
    return;
  }

  // The server upserts the session, owns the `earliest_session_at` floor
  // (recomputing it when an edit moves the previously-earliest session later),
  // and — when `sessionIsLive` — updates the user's live status. The optimistic
  // data clean-replaces the cached snapshot so drinks removed during the session
  // don't linger; non-strict floor changes are reconciled by the inline/pushed
  // response.
  API.write(
    WRITE_COMMANDS.UPDATE_SESSION,
    {
      sessionId: sessionKey,
      session: sessionData,
      sessionIsLive: !!sessionIsLive,
    },
    {
      optimisticData: sessionFinalizeOptimisticData(
        userID,
        sessionKey,
        sessionData,
      ),
      // A read that lands before this write is acknowledged may carry the
      // server's copy from before it (still ongoing, say); the saved session
      // goes back on top of it (Kiroku#1918), with the photos as they are by
      // then (`SessionRebase`).
      rebaseData: cachedSessionReplace(userID, sessionKey, sessionData),
      // The ack lets a later snapshot that still shows this session as
      // ongoing be recognised as older than the finalize.
      successData: [sessionWriteAckData(sessionKey)],
      // Applied only if the request queue permanently drops this request (a
      // deterministic server rejection; transient failures are
      // never dropped). Nothing later re-sends a finalize, so park the full
      // payload; the next app run re-enqueues it once
      // (`resendUnsyncedSessionWrites`) and a successful delivery clears it.
      // The session stays as saved on this device, and the user is told so.
      ...(!isSharedSessionId(sessionKey) && {
        refusalError: ERRORS.SESSION.NOT_SAVED_YET,
      }),
      failureData: [
        {
          onyxMethod: Onyx.METHOD.MERGE,
          key: ONYXKEYS.UNSYNCED_SESSION_WRITES,
          value: {
            [sessionKey]: {
              sessionId: sessionKey,
              session: sessionData,
              userID,
              sessionIsLive: !!sessionIsLive,
              enqueuedAt: Date.now(),
            },
          },
        },
      ],
    },
  );

  await Onyx.set(onyxKey, null);
}

/**
 * Whether the session is in the cached snapshot, so that it has been saved. A
 * new session in the edit flow isn't until its first save.
 */
function isSessionStored(
  userID: UserID | undefined,
  sessionId: DrinkingSessionId,
): boolean {
  return !!userID && !!cachedSessions?.[userID]?.[sessionId];
}

/**
 * Drop the live buffer if it holds this session, along with any save of it
 * that hasn't gone out. Returns whether it did. The stored buffer is left to
 * the caller, to clear in one batch with whatever else it changes.
 */
function detachLiveBuffer(
  sessionId: DrinkingSessionId,
  isLive = false,
): boolean {
  const isBuffered = ongoingSessionData?.id === sessionId;
  if (isLive || isBuffered) {
    cancelLiveSessionPersist();
    DSUtils.clearOngoingSessionCache();
    clearLiveSessionSyncState();
  }
  return isBuffered;
}

/**
 * Take this session out of the live buffer if it holds it. For a finished
 * session that is about to be deleted (`actions/SessionDelete`): a stale copy
 * of it can sit in the buffer (see `sendSessionDelete`), and Home would keep
 * showing a live card for it. And for a shared one that is over for the user.
 *
 * If they kept another session separate from the shared one, it's live again,
 * and in the same write: it has been running all along, and with the buffer
 * empty the next live session would start beside it and have the server close
 * it. When it has to wait (`canBecomeLive`), the buffer is only emptied.
 */
function clearLiveBufferOf(
  sessionId: DrinkingSessionId,
  sessions = getOwnCachedSessions(),
): Promise<void> {
  const next =
    ongoingSessionData?.id === sessionId
      ? getSessionToResume(sessionId, sessions)
      : undefined;
  if (next && canBecomeLive(next.id)) {
    resumedSessionId = next.id;
    return adoptLiveSession(next, next.id);
  }
  return detachLiveBuffer(sessionId)
    ? Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null)
    : Promise.resolve();
}

/** Empty the edit buffer, along with whatever in it wasn't saved. */
function clearEditBuffer(): Promise<void> {
  return Onyx.set(ONYXKEYS.EDIT_SESSION_DATA, null);
}

/**
 * Delete a session for good: here at once, and on the server as soon as the
 * queue gets to it. The edit buffer isn't touched, because by the time a held
 * delete is sent it may hold another session.
 */
async function sendSessionDelete(
  userID: UserID,
  sessionKey: DrinkingSessionId,
  sessionIsLive = false,
): Promise<void> {
  // A shared session is not the member's to delete, only their copy of it is,
  // and that is an op of its own (`SharedSessionOps.deleteSharedSessionCopy`).
  // The server refuses this one, so a stray caller is stopped here.
  if (isSharedSessionId(sessionKey)) {
    Log.warn('[DrinkingSession] Not deleting a shared session', {
      sessionId: sessionKey,
    });
    return;
  }
  // This delete must be the deterministic last writer for the session. Cancel any
  // pending debounced live persist, and synchronously drop the cached ongoing
  // copy so a stray tap landing in this same tick can't re-create the session.
  // The sync stamps go too: there is nothing left to persist.
  //
  // The live buffer can hold the session even when the caller deletes it as a
  // finished one: Home adopts a session into the buffer from any copy that
  // says it is ongoing, and a stale copy said so after the user had ended it
  // (Kiroku#1917). Whatever put it there, deleting the session drops every
  // local copy of it, or Home keeps a live card for a session that is gone
  // and the next drink would re-create it on the server.
  //
  // What a refusal puts back is read first. For a live session that is the
  // buffer's copy: the stored one can lack its drinks until it ends. Only the
  // stored copy goes back, never the buffer, which may hold the user's next
  // session by then. Home takes a running one from there at the next app open.
  // A session that was never saved has nothing to come back to.
  const live = sessionIsLive
    ? DSUtils.getDrinkingSessionData(sessionKey)
    : undefined;
  const deleted = live
    ? withCachedPhotos(
        userID,
        sessionKey,
        withDrinksFromOthers(live, sessionKey),
      )
    : cachedSessions?.[userID]?.[sessionKey];
  const isBuffered = detachLiveBuffer(sessionKey, sessionIsLive);
  const optimisticData: OnyxUpdate[] = [
    cachedSessionPatch(userID, sessionKey, null),
  ];
  if (isBuffered) {
    // In the same batch as the snapshot removal, so Home never sees one
    // without the other.
    optimisticData.push({
      onyxMethod: Onyx.METHOD.SET,
      key: ONYXKEYS.ONGOING_SESSION_DATA,
      value: null,
    });
  }

  // The server removes the session and its GPS locations, recomputes the
  // `earliest_session_at` floor, and — when `sessionIsLive` — clears the user's
  // live status. The optimistic data removes the session from the cached
  // snapshot; the new floor is reconciled by the inline/pushed response.
  API.write(
    WRITE_COMMANDS.DELETE_SESSION,
    {sessionId: sessionKey, sessionIsLive},
    {
      optimisticData,
      // A read that lands before this delete is acknowledged must not put the
      // session back (Kiroku#1917, #1918).
      rebaseData: [cachedSessionPatch(userID, sessionKey, null)],
      successData: [
        // A later snapshot that still lists the session is older than this
        // delete and must not resurrect it as live.
        sessionWriteAckData(sessionKey),
        // Nor may a save of it that was refused, sent again at the next launch.
        {
          onyxMethod: Onyx.METHOD.MERGE,
          key: ONYXKEYS.UNSYNCED_SESSION_WRITES,
          value: {[sessionKey]: null},
        },
      ],
      ...(deleted && {
        refusalError: sessionIsLive
          ? ERRORS.SESSION.DISCARD_FAILED
          : ERRORS.SESSION.DELETE_FAILED,
        failureData: [cachedSessionPatch(userID, sessionKey, deleted)],
      }),
    },
  );

  await Onyx.set(`${ONYXKEYS.COLLECTION.SESSION_LOCATIONS}${sessionKey}`, null);
}

/**
 * Delete the session open in an editing buffer, with no way back, and empty
 * the buffer. A saved session goes through `SessionDelete.holdSessionDelete`,
 * which offers an undo first.
 *
 * @param userID User ID
 * @param sessionKey ID of the session to remove
 * @param onyxKey The buffer it's open in
 * @param sessionIsLive Whether it's the running session
 */
async function removeDrinkingSessionData(
  userID: string,
  sessionKey: string,
  onyxKey: OnyxKey,
  sessionIsLive?: boolean,
): Promise<void> {
  const deletion = sendSessionDelete(userID, sessionKey, !!sessionIsLive);
  LoggingFlow.finished(sessionKey, 'discarded');
  await Onyx.set(onyxKey, null);
  await deletion;
}

/**
 * Update the drinks list in a drinking session. Perform the changes locally and update the Onyx store.
 *
 * @param sessionId ID of the session to update.
 * @param drinks The drinks to add or remove.
 * @param drinksToUnits Drink to units mapping.
 * @param action The action to perform (i.e., add, remove,...).
 * @returns For ADD actions, the timestamp under which the drink was recorded
 *   when the count for this drink actually grew (so callers like the
 *   location-capture path don't fire for adds rejected by the max-units
 *   guard). Undefined for REMOVE or when nothing changed.
 */
function updateDrinks(
  sessionId: DrinkingSessionId | undefined,
  drinkKey: DrinkKey,
  amount: number,
  action: ValueOf<typeof CONST.DRINKS.ACTIONS>,
  drinksToUnits: DrinksToUnits | undefined,
): DrinksTimestamp | undefined {
  if (!drinksToUnits || !sessionId) {
    return undefined;
  }
  const session = DSUtils.getDrinkingSessionData(sessionId);
  const onyxKey = DSUtils.getDrinkingSessionOnyxKey(sessionId);
  if (!session || !onyxKey) {
    return undefined;
  }
  if (isSchemaV2Session(session)) {
    return updateEntries(
      session,
      onyxKey,
      drinkKey,
      amount,
      action,
      drinksToUnits,
    );
  }

  const previousDrinks = session.drinks ?? {};
  const drinksList = DSUtils.modifySessionDrinks(
    session,
    drinkKey,
    amount,
    action,
    drinksToUnits,
  );

  // Compose on the freshest value: update the cached copy synchronously so a
  // rapid follow-up mutation (e.g. a remove tapped right after several adds)
  // composes on the latest drinks instead of the stale Onyx.connect snapshot,
  // which lags while the JS thread is busy persisting. Without this the remove's
  // `Onyx.set` below wipes adds that haven't propagated back to the cache yet.
  const updatedSession: DrinkingSession = {...session, drinks: drinksList};
  DSUtils.setLocalSessionCache(onyxKey, updatedSession);

  // Merge can only be used when adding drinks, or when removing drinks does not delete the drink key
  if (action === CONST.DRINKS.ACTIONS.ADD) {
    Onyx.merge(onyxKey, {
      drinks: drinksList,
    });
  } else {
    Onyx.set(onyxKey, updatedSession);
  }

  // Live (ongoing) sessions sync to the server through the debounced action-layer
  // persist; edit sessions persist only on save, so don't schedule for them.
  if (onyxKey === ONYXKEYS.ONGOING_SESSION_DATA) {
    recordLiveSessionEdit(sessionId);
  }

  if (action !== CONST.DRINKS.ACTIONS.ADD || !drinksList) {
    return undefined;
  }
  // Find the latest timestamp whose count for this drink actually increased.
  // Skips the no-op case where addDrinksToList rejected the add (max units).
  let added: DrinksTimestamp | undefined;
  for (const timestampStr of Object.keys(drinksList)) {
    const timestamp = Number(timestampStr);
    const newCount = drinksList[timestamp]?.[drinkKey] ?? 0;
    const oldCount = previousDrinks[timestamp]?.[drinkKey] ?? 0;
    if (newCount > oldCount && (added === undefined || timestamp > added)) {
      added = timestamp;
    }
  }
  if (added !== undefined) {
    LoggingFlow.drinkAdded(session);
  }
  return added;
}

/**
 * The Sessions v2 half of `updateDrinks`: change the session's entries and
 * merge only the changed ones into Onyx (an add appends one entry, a remove
 * tombstones or reduces existing ones; keys are never removed). Same cache,
 * persist and return contract as the legacy path.
 */
function updateEntries(
  session: DrinkingSession,
  onyxKey: OnyxStoreKey,
  drinkKey: DrinkKey,
  amount: number,
  action: ValueOf<typeof CONST.DRINKS.ACTIONS>,
  drinksToUnits: DrinksToUnits,
  overrides: AddEntryOverrides = {},
): DrinksTimestamp | undefined {
  const authorUid = getFirebaseAuth().currentUser?.uid;
  if (!authorUid) {
    Log.warn('updateDrinks: no signed-in user to author the entry');
    return undefined;
  }
  const {patch, addedTs} = DSUtils.modifySessionEntries(
    // An add has to fit in with what others poured. A removal is of a drink the
    // user can see.
    action === CONST.DRINKS.ACTIONS.ADD
      ? withDrinksFromOthers(session)
      : session,
    drinkKey,
    amount,
    action,
    drinksToUnits,
    authorUid,
    getEntrySource(),
    generatePushID,
    overrides,
  );
  return applyEntriesPatch(session, onyxKey, patch) ? addedTs : undefined;
}

/**
 * Persist a change to a session's entries: the one place every entry mutation
 * (a tap, a preset add, a retro-add, a per-entry edit, a delete) goes through.
 *
 * A live session's entries go out as ops, one per changed entry: an add
 * appends, a removal that empties an entry tombstones it, one that only
 * reduces it edits its count. Each op carries its patch as optimistic data, so
 * the change shows instantly and a rejection undoes exactly that entry. An
 * edit session stays local until it is saved, as it always has, and
 * `saveDrinkingSessionData` diffs it into ops then.
 *
 * Returns whether anything changed.
 */
function applyEntriesPatch(
  session: DrinkingSession,
  onyxKey: OnyxStoreKey,
  patch: SessionEntries,
): boolean {
  if (Object.keys(patch).length === 0) {
    return false;
  }
  LoggingFlow.entriesChanged(session, patch);
  const userID = getFirebaseAuth().currentUser?.uid;
  if (onyxKey === ONYXKEYS.CACHED_DRINKING_SESSIONS && session.id && userID) {
    // Ended elsewhere a moment ago (`resolveEntryTarget`).
    sendSessionOps(
      buildEntryPatchOps(session.entries, patch),
      session.id,
      cachedSessionApplier(userID, session.id),
      {
        error: ERRORS.SESSION.CHANGE_FAILED,
        undoBase: getStoredUndoBase(session),
      },
    );
    return true;
  }
  // Compose the next mutation on the freshest value, not on a lagging
  // Onyx.connect snapshot: the cache is read synchronously by the next tap.
  DSUtils.setLocalSessionCache(onyxKey, {
    ...session,
    entries: {...session.entries, ...patch},
  });

  if (
    onyxKey === ONYXKEYS.ONGOING_SESSION_DATA &&
    session.id &&
    shouldUseSessionOps(session)
  ) {
    sendSessionOps(
      buildEntryPatchOps(session.entries, patch),
      session.id,
      liveBufferApplier(),
    );
    return true;
  }

  Onyx.merge(onyxKey, {entries: patch});
  if (onyxKey === ONYXKEYS.ONGOING_SESSION_DATA) {
    recordLiveSessionEdit(session.id);
  }
  return true;
}

/**
 * The session and the Onyx key it is being edited under, or `undefined`. A
 * session that was ended elsewhere under the user's hands isn't in a buffer any
 * more, and its stored copy takes the change.
 */
function resolveEntryTarget(sessionId: DrinkingSessionId | undefined):
  | {
      session: DrinkingSession;
      onyxKey: OnyxStoreKey;
      sessionId: DrinkingSessionId;
    }
  | undefined {
  const session = DSUtils.getDrinkingSessionData(sessionId);
  const onyxKey = DSUtils.getDrinkingSessionOnyxKey(sessionId);
  if (!session || !onyxKey || !sessionId) {
    const ended = getSessionEndedElsewhere(sessionId);
    return (
      ended && {
        session: ended,
        onyxKey: ONYXKEYS.CACHED_DRINKING_SESSIONS,
        sessionId: ended.id,
      }
    );
  }
  if (!isSchemaV2Session(session)) {
    Log.warn(
      '[DrinkingSession] Entry-targeted writes need a schema 2 session',
      {sessionId},
    );
    return undefined;
  }
  return {session, onyxKey, sessionId};
}

/**
 * Add ONE entry, naming the serving and the time it happened: the capture
 * UI's preset add and retro-add ("this beer was 20 minutes ago").
 *
 * `updateDrinks` is still the plain "+1 of this type" path and goes through
 * the same code; this exists so the UI can say which serving and which moment
 * without the caller having to reach into the utils.
 *
 * Returns the new entry's id and time, which the caller needs to offer undo.
 */
function addSessionEntry(
  sessionId: DrinkingSessionId | undefined,
  options: {
    drinkKey: DrinkKey;
    amount?: number;
    drinksToUnits: DrinksToUnits | undefined;
    /**
     * The id for the entry, from a caller that may have to send it again: the
     * server takes a drink that arrives twice under one id as the same drink.
     */
    entryId?: SessionEntryId;
  } & AddEntryOverrides,
): {entryId: SessionEntryId; ts: number} | undefined {
  const target = resolveEntryTarget(sessionId);
  const authorUid = getFirebaseAuth().currentUser?.uid;
  if (!target || !authorUid || !options.drinksToUnits) {
    return undefined;
  }
  const {ts: overrideTs, volume_ml: volumeMl, abv} = options;
  const {patch, addedTs} = DSUtils.modifySessionEntries(
    withDrinksFromOthers(target.session),
    options.drinkKey,
    options.amount ?? 1,
    CONST.DRINKS.ACTIONS.ADD,
    options.drinksToUnits,
    authorUid,
    getEntrySource(),
    () => options.entryId ?? generatePushID(),
    {ts: overrideTs, volume_ml: volumeMl, abv},
  );
  const [entryId] = Object.keys(patch);
  if (
    !applyEntriesPatch(target.session, target.onyxKey, patch) ||
    addedTs === undefined
  ) {
    return undefined;
  }
  return {entryId, ts: addedTs};
}

/**
 * Change ONE named entry: the per-entry edit from the session timeline. Only
 * the fields named move, and an edit that changes nothing sends nothing.
 */
function editSessionEntry(
  sessionId: DrinkingSessionId | undefined,
  entryId: SessionEntryId,
  fields: AddEntryOverrides & {count?: number; drinkKey?: DrinkKey},
): void {
  const target = resolveEntryTarget(sessionId);
  if (!target) {
    return;
  }
  const patch = DSUtils.editSessionEntryById(
    target.session,
    entryId,
    {
      ts: fields.ts,
      volume_ml: fields.volume_ml,
      abv: fields.abv,
      count: fields.count,
      key: fields.drinkKey,
    },
    DateUtils.getServerTime(),
  );
  applyEntriesPatch(target.session, target.onyxKey, patch);
}

/**
 * Set a session's start and end time of day. Until now only whole-day shifts
 * were possible (`updateSessionDate`), which could move a session to another
 * date but never fix a start time that was half an hour out.
 *
 * Both times are absolute, so the write is replay-safe and the server owns the
 * `earliest_session_at` floor it may move.
 *
 * @param newEndTime Left out for a running session. Its `end_time` is only the
 *   stamp it started with, and moves along when the start passes it: the server
 *   refuses an end before the start.
 */
function setSessionTimes(
  sessionId: DrinkingSessionId | undefined,
  startTime: number,
  newEndTime?: number,
): void {
  const session = DSUtils.getDrinkingSessionData(sessionId);
  const onyxKey = DSUtils.getDrinkingSessionOnyxKey(sessionId);
  if (!session || !onyxKey || !sessionId) {
    return;
  }
  if (isRefusedOnSharedSession(sessionId, 'times')) {
    return;
  }
  const endTime =
    newEndTime ?? Math.max(session.end_time ?? startTime, startTime);
  if (session.start_time === startTime && session.end_time === endTime) {
    return;
  }
  const updated: DrinkingSession = {
    ...session,
    start_time: startTime,
    end_time: endTime,
  };
  DSUtils.setLocalSessionCache(onyxKey, updated);

  if (
    onyxKey === ONYXKEYS.ONGOING_SESSION_DATA &&
    sendLiveSessionDiff(session, updated, {
      shouldIncludeEntries: false,
      shouldIncludeEnd: false,
    })
  ) {
    return;
  }
  Onyx.merge(onyxKey, {start_time: startTime, end_time: endTime});
  if (onyxKey === ONYXKEYS.ONGOING_SESSION_DATA) {
    recordLiveSessionEdit(sessionId);
  }
}

/**
 * Delete ONE named entry: the precise delete, where the user pointed at a
 * drink in the session timeline rather than at a drink type.
 *
 * This is what entries buy over legacy buckets. A bucket holds a count and no
 * identity, so `removeDrinksFromList` can only guess which drink a removal
 * means (newest bucket first) and a rewrite of the bucket races every other
 * writer. Here the delete names the entry, the server tombstones exactly that
 * key, and a phone and a watch deleting different drinks at the same moment
 * cannot touch each other's.
 *
 * A no-op for a legacy session (no entry ids to name) and for an entry that
 * is already a tombstone, so a double tap on delete cannot fail.
 */
function removeSessionEntry(
  sessionId: DrinkingSessionId | undefined,
  entryId: SessionEntryId,
): void {
  const target = resolveEntryTarget(sessionId);
  if (!target) {
    return;
  }
  const patch = DSUtils.removeSessionEntryById(
    target.session,
    entryId,
    DateUtils.getServerTime(),
  );
  applyEntriesPatch(target.session, target.onyxKey, patch);
}

/**
 * Update a drinking session note
 *
 * @param session The session to update
 * @param newNote The new note
 * @returns void
 */
function updateNote(
  session: DrinkingSession | undefined,
  newNote: string,
): void {
  const onyxKey = DSUtils.getDrinkingSessionOnyxKey(session?.id);
  if (!onyxKey) {
    const ended = getSessionEndedElsewhere(session?.id);
    if (ended) {
      sendStoredMetaOp(
        ended.id,
        ended,
        buildSetNoteOp(ended.note ?? '', newNote),
      );
    }
    return;
  }
  const current = DSUtils.getDrinkingSessionData(session?.id) ?? session;
  if (current) {
    DSUtils.setLocalSessionCache(onyxKey, {...current, note: newNote});
  }
  if (
    onyxKey === ONYXKEYS.ONGOING_SESSION_DATA &&
    sendLiveMetaOp(current, buildSetNoteOp(current?.note ?? '', newNote))
  ) {
    return;
  }
  Onyx.merge(onyxKey, {note: newNote});
  if (onyxKey === ONYXKEYS.ONGOING_SESSION_DATA) {
    recordLiveSessionEdit(current?.id ?? session?.id);
  }
}

/**
 * Set the caption of a session open in the live or edit buffer: the public
 * text friends read on its card (feed spec 4.3), unlike the note, which
 * nobody else sees. Same path as {@link updateNote}: a live session sends the
 * op now, an edited one keeps it in the buffer and its save sends it.
 *
 * The empty string clears the caption. It stays in the buffer as `''` rather
 * than being dropped, so a whole-session save of a legacy session still tells
 * the server to clear it.
 */
function updateCaption(
  session: DrinkingSession | undefined,
  newCaption: string,
): void {
  const onyxKey = DSUtils.getDrinkingSessionOnyxKey(session?.id);
  const caption = newCaption.trim();
  if (!onyxKey) {
    const ended = getSessionEndedElsewhere(session?.id);
    if (ended) {
      sendStoredMetaOp(
        ended.id,
        ended,
        buildSetCaptionOp(ended.caption, caption),
      );
    }
    return;
  }
  const current = DSUtils.getDrinkingSessionData(session?.id) ?? session;
  if (caption === (current?.caption ?? '')) {
    return;
  }
  if (current) {
    DSUtils.setLocalSessionCache(onyxKey, {...current, caption});
  }
  if (
    onyxKey === ONYXKEYS.ONGOING_SESSION_DATA &&
    sendLiveMetaOp(current, buildSetCaptionOp(current?.caption, caption))
  ) {
    return;
  }
  Onyx.merge(onyxKey, {caption});
  if (onyxKey === ONYXKEYS.ONGOING_SESSION_DATA) {
    recordLiveSessionEdit(current?.id ?? session?.id);
  }
}

/**
 * Send one meta op for a session that is NOT open in a buffer: renamed or made
 * private from its summary, where there is nothing left to save it. Returns
 * whether it did, so the caller falls through to the whole-session write for a
 * legacy session or a switched-off flag.
 *
 * The optimistic patch lands on the stored copy
 * (`cachedSessionApplier`) rather than on a buffer, because that stored copy is
 * what the summary is rendering.
 */
function sendStoredMetaOp(
  sessionId: DrinkingSessionId,
  session: DrinkingSession,
  op: PendingSessionOp,
): boolean {
  const userID = getFirebaseAuth().currentUser?.uid;
  if (!userID || !shouldUseSessionOps(session)) {
    return false;
  }
  sendSessionOps([op], sessionId, cachedSessionApplier(userID, sessionId), {
    error: ERRORS.SESSION.CHANGE_FAILED,
    undoBase: getStoredUndoBase(session),
  });
  return true;
}

/**
 * What a whole-session write that changes one field of a stored session does
 * when the server refuses it: the field goes back, and the user is told.
 */
function getStoredChangeRefusal(
  userID: UserID,
  sessionId: DrinkingSessionId,
  session: DrinkingSession,
  undo: SessionPatch,
): Pick<OnyxData, 'failureData' | 'refusalError'> {
  return {
    failureData: [
      cachedSessionApplier(
        userID,
        sessionId,
      )({...getStoredUndoBase(session), ...undo}),
    ],
    ...(!isSharedSessionId(sessionId) && {
      refusalError: ERRORS.SESSION.CHANGE_FAILED,
    }),
  };
}

/**
 * Rename a session (RFC §9).
 *
 * A session the user is currently in (live or being edited) lives in an Onyx
 * buffer, so the new name goes there and the session's own save persists it,
 * exactly like the note. A session that is already stored (renamed from its
 * summary, where there is no buffer) has nothing left to save it, so the new
 * name goes straight through the session update path.
 *
 * Renaming a legacy session writes `name` and nothing else: the session keeps
 * its schema, and only the backfill promotes it (RFC §11).
 *
 * An empty name takes the session back to its generated default, which is
 * shown for any session without a name. A name equal to the one the session
 * already has (or no name for a session that has none) writes nothing.
 */
function updateSessionName(
  sessionId: DrinkingSessionId | undefined,
  session: DrinkingSession | undefined,
  newName: string,
): void {
  if (!sessionId || !session) {
    Log.warn('updateSessionName: no session to rename');
    return;
  }
  if (isRefusedOnSharedSession(sessionId, 'rename')) {
    return;
  }
  const name = newName.trim();
  const onyxKey = DSUtils.getDrinkingSessionOnyxKey(sessionId);
  if (onyxKey) {
    const current = DSUtils.getDrinkingSessionData(sessionId) ?? session;
    if (name === (current.name ?? '')) {
      return;
    }
    DSUtils.setLocalSessionCache(onyxKey, {...current, name});
    // A LIVE session sends the op now; an EDIT buffer keeps it local and the
    // save diffs it out, which is how every other edited field behaves.
    if (
      onyxKey === ONYXKEYS.ONGOING_SESSION_DATA &&
      sendLiveMetaOp(current, buildRenameOp(current.name, name))
    ) {
      return;
    }
    Onyx.merge(onyxKey, {name});
    if (onyxKey === ONYXKEYS.ONGOING_SESSION_DATA) {
      recordLiveSessionEdit(sessionId);
    }
    return;
  }

  if (name === (session.name ?? '')) {
    return;
  }
  if (sendStoredMetaOp(sessionId, session, buildRenameOp(session.name, name))) {
    return;
  }

  const userID = getFirebaseAuth().currentUser?.uid;
  if (!userID) {
    Log.warn('updateSessionName: no signed-in user to rename the session for');
    return;
  }
  const renamed = withCachedPhotos(userID, sessionId, {...session, name});
  API.write(
    WRITE_COMMANDS.UPDATE_SESSION,
    {
      sessionId,
      session: renamed,
      sessionIsLive: false,
    },
    {
      optimisticData: sessionUpsertOptimisticData(userID, sessionId, renamed),
      rebaseData: cachedSessionReplace(userID, sessionId, renamed),
      ...getStoredChangeRefusal(userID, sessionId, session, {
        name: session.name ?? null,
      }),
    },
  );
}

/**
 * Set a session's visibility (RFC §4.2). Same two cases as
 * {@link updateSessionName}: a session open in a buffer gets the value there
 * and its own save persists it, an already-stored session goes straight
 * through the session update path.
 *
 * A session with no `visibility` is `friends`, the RFC's default, and the
 * server reads it that way too, so setting it on a legacy session writes the
 * field without changing the session's schema.
 */
function updateSessionVisibility(
  sessionId: DrinkingSessionId | undefined,
  session: DrinkingSession | undefined,
  visibility: SessionVisibility,
): void {
  if (!sessionId || !session) {
    Log.warn('updateSessionVisibility: no session to update');
    return;
  }
  const onyxKey = DSUtils.getDrinkingSessionOnyxKey(sessionId);
  if (onyxKey) {
    const current = DSUtils.getDrinkingSessionData(sessionId) ?? session;
    DSUtils.setLocalSessionCache(onyxKey, {...current, visibility});
    if (
      onyxKey === ONYXKEYS.ONGOING_SESSION_DATA &&
      sendLiveMetaOp(
        current,
        buildSetVisibilityOp(current.visibility, visibility),
      )
    ) {
      return;
    }
    Onyx.merge(onyxKey, {visibility});
    if (onyxKey === ONYXKEYS.ONGOING_SESSION_DATA) {
      recordLiveSessionEdit(sessionId);
    }
    return;
  }

  if (
    sendStoredMetaOp(
      sessionId,
      session,
      buildSetVisibilityOp(session.visibility, visibility),
    )
  ) {
    return;
  }

  const userID = getFirebaseAuth().currentUser?.uid;
  if (!userID) {
    Log.warn('updateSessionVisibility: no signed-in user to update it for');
    return;
  }
  const updated = withCachedPhotos(userID, sessionId, {
    ...session,
    visibility,
  });
  API.write(
    WRITE_COMMANDS.UPDATE_SESSION,
    {
      sessionId,
      session: updated,
      sessionIsLive: false,
    },
    {
      optimisticData: sessionUpsertOptimisticData(userID, sessionId, updated),
      rebaseData: cachedSessionReplace(userID, sessionId, updated),
      ...getStoredChangeRefusal(userID, sessionId, session, {
        visibility: session.visibility ?? null,
      }),
    },
  );
}

function updateBlackout(
  session: DrinkingSession | undefined,
  blackout: boolean,
): void {
  const onyxKey = DSUtils.getDrinkingSessionOnyxKey(session?.id);
  if (!onyxKey) {
    return;
  }
  const current = DSUtils.getDrinkingSessionData(session?.id) ?? session;
  if (current) {
    DSUtils.setLocalSessionCache(onyxKey, {...current, blackout});
  }
  if (
    onyxKey === ONYXKEYS.ONGOING_SESSION_DATA &&
    sendLiveMetaOp(current, buildSetBlackoutOp(!!current?.blackout, blackout))
  ) {
    return;
  }
  Onyx.merge(onyxKey, {blackout});
  if (onyxKey === ONYXKEYS.ONGOING_SESSION_DATA) {
    recordLiveSessionEdit(current?.id ?? session?.id);
  }
}

/**
 * Update a drinking session timezone
 *
 * @param session The session to update
 * @param newTimezone The new timezone
 * @returns void
 */
function updateTimezone(
  session: DrinkingSession | undefined,
  newTimezone: SelectedTimezone,
): void {
  const onyxKey = DSUtils.getDrinkingSessionOnyxKey(session?.id);
  if (!onyxKey || isRefusedOnSharedSession(session?.id, 'timezone')) {
    return;
  }
  const current = DSUtils.getDrinkingSessionData(session?.id) ?? session;
  if (current) {
    DSUtils.setLocalSessionCache(onyxKey, {...current, timezone: newTimezone});
  }
  // The timezone rides on `set_times`: it is the clock the session's start and
  // end read in, so it is the same question and needs no op of its own. The
  // times go out unchanged, which the server applies absolutely and which
  // leaves the earliest-session floor alone.
  if (
    current &&
    onyxKey === ONYXKEYS.ONGOING_SESSION_DATA &&
    sendLiveSessionDiff(
      current,
      {...current, timezone: newTimezone},
      {
        shouldIncludeEntries: false,
        shouldIncludeEnd: false,
      },
    )
  ) {
    return;
  }
  Onyx.merge(onyxKey, {timezone: newTimezone});
  if (onyxKey === ONYXKEYS.ONGOING_SESSION_DATA) {
    recordLiveSessionEdit(current?.id ?? session?.id);
  }
}

/**
 * Move a session to another day, the one it then belongs to (`getStartOnDay`).
 * Its start keeps its clock time there, also across a clock change, and
 * everything else moves by as much, so durations and the order of the drinks
 * hold.
 *
 * @param sessionId The ID of the session to modify
 * @param session The session to modify
 * @param day The day to move it to
 * @param shouldUpdateLiveSessionData Whether to update the live session data or not. If not specified, the function updates the edit session data.
 * @returns The modified session
 */
async function updateSessionDate(
  sessionId: DrinkingSessionId,
  session: DrinkingSession,
  day: DateString,
  shouldUpdateLiveSessionData?: boolean,
): Promise<void> {
  if (isRefusedOnSharedSession(sessionId, 'date')) {
    return;
  }
  const newStartTime = getStartOnDay(
    session,
    DSUtils.getSessionTimezone(session),
    day,
    getOwnDayStartHour(),
  );
  const modifiedSession = DSUtils.shiftSessionTimestamps(
    session,
    session.start_time - newStartTime,
  );
  const onyxKey = shouldUpdateLiveSessionData
    ? ONYXKEYS.ONGOING_SESSION_DATA
    : ONYXKEYS.EDIT_SESSION_DATA;
  await updateLocalData(onyxKey, modifiedSession, sessionId);
  if (!shouldUpdateLiveSessionData) {
    // An edit session persists on save, which diffs it into ops then.
    return;
  }
  // Another day moves the session's times AND every drink in it, so on the op
  // path it is `set_times` plus one `edit_entry` per entry, each naming the
  // timestamp it must end up with. A single "shift by a day" op would be
  // shorter, but a shift is relative: a client that re-minted it after losing
  // the answer would shift the session twice.
  if (
    sendLiveSessionDiff(session, modifiedSession, {
      shouldIncludeEntries: true,
      shouldIncludeEnd: false,
    })
  ) {
    return;
  }
  recordLiveSessionEdit(sessionId);
}

/** Generate a new key for a drinking session */
function generateDrinkingSessionId(user: User | null): DrinkingSessionId {
  if (!user) {
    throw new Error(Localize.translateLocal('common.error.userNull'));
  }
  return generatePushID();
}

/**
 * Make a session entered after the fact, and put it in the edit buffer unless
 * told not to. Nothing is stored until it's saved.
 *
 * @param openedFrom What the user made it with (`withOpenedFrom`)
 */
async function getNewSessionToEdit(
  user: User | null,
  currentDate: Date,
  timezone: SelectedTimezone | undefined,
  openedFrom: SessionOpenedFrom,
  shouldUpdateLocalData = true,
): Promise<DrinkingSession> {
  if (!user) {
    throw new Error('User is null when trying to create a new session');
  }
  const newSessionId = generateDrinkingSessionId(user);
  const timestamp = currentDate.getTime();
  const newSession: DrinkingSession = withOpenedFrom(
    withSchemaV2Meta(
      DSUtils.getEmptySession({
        id: newSessionId,
        start_time: timestamp,
        end_time: timestamp,
        type: CONST.SESSION.TYPES.EDIT,
        timezone,
      }),
    ),
    openedFrom,
  );

  if (shouldUpdateLocalData) {
    await updateLocalData(ONYXKEYS.EDIT_SESSION_DATA, newSession, newSessionId);
    LoggingFlow.opened(newSessionId, 'past');
  }

  return newSession;
}

/** Set a value under the isCreatingNewSession onyx key */
async function setIsCreatingNewSession(val: boolean): Promise<void> {
  await Onyx.merge(ONYXKEYS.IS_CREATING_NEW_SESSION, val);
}

/**
 * Navigate to the an ongoing session screen
 *
 * Assume the session data is correctly synced with the local ongoingSessionData Onyx object
 *
 * @param sessionId ID of the session to navigate to
 * @param session Current session data
 */
function navigateToOngoingSessionScreen(): void {
  if (!ongoingSessionData?.id) {
    showAlert(Localize.translateLocal('drinkingSession.error.missingId'));
    return;
  }
  Navigation.navigate(
    ROUTES.DRINKING_SESSION_LIVE.getRoute(ongoingSessionData.id),
  );
}

async function updateLocalSessionDataAndNavigate(
  sessionId: DrinkingSessionId | undefined,
  session: DrinkingSession | undefined,
  onyxKey: OnyxKey,
  route: Route,
): Promise<void> {
  if (!sessionId) {
    throw new Error(Localize.translateLocal('drinkingSession.error.missingId'));
  }
  if (session) {
    await updateLocalData(onyxKey, session, sessionId);
  }
  Navigation.navigate(route);
}

/**
 * Navigate to the edit session screen. If the session object is provided, update the local data before navigating.
 *
 * @param sessionId ID of the session to navigate to
 * @param session Current session data
 */
async function navigateToEditSessionScreen(
  sessionId: DrinkingSessionId | undefined,
  session?: DrinkingSession,
  backTo?: Route,
): Promise<void> {
  if (!sessionId) {
    throw new Error(Localize.translateLocal('drinkingSession.error.missingId'));
  }

  if (session) {
    editStartedFrom = {sessionId, session};
  }
  await updateLocalSessionDataAndNavigate(
    sessionId,
    session,
    ONYXKEYS.EDIT_SESSION_DATA,
    ROUTES.DRINKING_SESSION_EDIT.getRoute(sessionId, backTo),
  );
}

/**
 * Read a FRIEND's drinking sessions, windowed by `start_time` (`>= from`), via
 * the privacy-enforced `GET /v1/users/:uid/sessions` endpoint. This replaces the
 * client's direct, unguarded Firebase RTDB `get()` of `user_drinking_sessions/$uid`:
 * the API now enforces the friends + visibility check that used to live only in
 * the RTDB security rules (which the admin SDK bypasses).
 *
 * The server returns the windowed map as onyxData merged under
 * `cachedDrinkingSessions[userID]`. A denied / hidden read returns an EVICTION
 * (that key set to `null`) so a viewer who has lost access stops showing the
 * sessions they cached while previously allowed (Kiroku #786). Both flow through
 * the standard `SaveResponseInOnyx` pipeline; this returns the promise so the
 * fetch hook can clear its own loading state once the round-trip settles.
 *
 * The answer holds every session from `from` on that the user may see. So it
 * also takes out of the friend's map what it no longer carries from that range:
 * a session they have deleted or made private since (`GoneSessions`). The read
 * says when it was made for that (`sessionAnswersAtRead`, never sent). A read
 * that goes a year back or more also takes out what an earlier run left below
 * it.
 */
function openFriendDrinkingSessions(
  userID: UserID,
  from: number,
): Promise<void | Response> {
  const parameters: OpenFriendDrinkingSessionsParams = {
    userID,
    from,
    sessionAnswersAtRead: GoneSessions.getAnswersApplied(),
  };
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  return API.makeRequestWithSideEffects(
    READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
    parameters,
    {},
    CONST.API_REQUEST_TYPE.READ,
  );
}

/**
 * Read the newest of a friend's sessions started before `before`, however long
 * before (`useOlderFriendSessions`). They're merged like the window that
 * `openFriendDrinkingSessions` reads. Resolves with the page's cursor, or with
 * `undefined` when there was no answer or the friend can't be read any more.
 *
 * Not stamped with `updatesAppliedAtRead`: that marks a read of the user's own
 * sessions (see `ownSessionsReadParams`).
 */
async function openOlderFriendSessions(
  userID: UserID,
  before: number,
): Promise<SessionsPage | undefined> {
  const parameters: OpenSessionsPageParams = {
    userID,
    before,
    limit: CONST.OLDER_FRIEND_SESSIONS_PAGE_SIZE,
  };
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    READ_COMMANDS.OPEN_SESSIONS_PAGE,
    parameters,
    {},
    CONST.API_REQUEST_TYPE.READ,
  );
  return response?.sessionsPage;
}

/**
 * The parameters of every read of the signed-in user's own sessions: from
 * `from` up to where the map already reaches, never above it.
 *
 * The upper bound is what keeps such a read from undoing a session write. The
 * answer is merged into the map whenever it lands, and nothing orders it after
 * a write made while it was in flight. Without the bound it carried the live
 * and the recent sessions as the server held them when the read went out, so
 * a session ended in that window came back as ongoing, and Home adopted it
 * into the live buffer again (Kiroku#1917). Those sessions are app open's to
 * deliver anyway. Every own read builds its parameters here so none can leave
 * the bound out.
 *
 * The same ordering problem exists with an update from another device: one
 * applied while the read is in flight can be undone by the read's answer. The
 * bound does not help there, so the read is stamped with how many updates
 * the device had applied (`updatesAppliedAtRead`, never sent), and an answer
 * that lands after one more stops the history from being kept across launches
 * (see `SessionHistory`).
 */
function ownSessionsReadParams(
  userID: UserID,
  from: number,
): OpenFriendDrinkingSessionsParams {
  return {
    userID,
    from,
    before: SessionWindow.getOwnSessionsReadBefore(userID),
    updatesAppliedAtRead: SessionHistory.getAppliedUpdateCount(),
  };
}

/**
 * Read the signed-in user's own sessions from `from` up to where the map
 * already reaches (see `ownSessionsReadParams`): the calendar and Statistics
 * widening past app open's months. Same route and response handling as
 * `openFriendDrinkingSessions`, and it also returns the promise for the
 * caller's loading state.
 */
function openOwnDrinkingSessions(
  userID: UserID,
  from: number,
): Promise<void | Response> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  return API.makeRequestWithSideEffects(
    READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS,
    ownSessionsReadParams(userID, from),
    {},
    CONST.API_REQUEST_TYPE.READ,
  );
}

/** The read of the whole history that is still waited for. */
let historyReadUnderWay:
  | {userID: UserID; before: number | undefined; isOver: Promise<void>}
  | undefined;

/**
 * The rest of the signed-in user's history, read behind app open
 * (`OwnSessionHistorySync`): everything older than what app open delivered.
 * `API.read` waits for writes already queued, and the upper bound keeps a
 * write made while the read is in flight from being undone too (see
 * `ownSessionsReadParams`).
 *
 * @returns settles once the read is over, whether or not it came through. One
 *   without an answer for too long counts as failed, because `fetch` has no time
 *   limit on Android and may never settle. An answer that still comes is kept.
 */
function readFullSessionHistory(userID: UserID): Promise<void> {
  const params = ownSessionsReadParams(userID, 0);
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>(resolve => {
    timeoutId = setTimeout(resolve, CONST.SESSION_HISTORY_READ_TIMEOUT_MS);
  });
  const read = {
    userID,
    before: params.before,
    isOver: Promise.race([
      API.read(READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS, params),
      timeout,
    ]).then(() => {
      clearTimeout(timeoutId);
      if (historyReadUnderWay === read) {
        historyReadUnderWay = undefined;
      }
    }),
  };
  historyReadUnderWay = read;
  return read.isOver;
}

/**
 * The same for a screen that needs the history now: joins the read that is
 * under way behind app open, and only makes one of its own when there is none,
 * or none that is still waited for.
 * One that stops at another point than the map does now is no use, because the
 * map was replaced since.
 */
function ensureFullSessionHistoryRead(userID: UserID): Promise<void> {
  const underWay = historyReadUnderWay;
  return underWay?.userID === userID &&
    underWay.before === SessionWindow.getOwnSessionsReadBefore(userID)
    ? underWay.isOver
    : readFullSessionHistory(userID);
}

export {
  addSessionEntry,
  adoptLiveSession,
  cachedSessionApplier,
  clearEditBuffer,
  clearLiveBufferOf,
  detachLiveBuffer,
  editSessionEntry,
  ensureFullSessionHistoryRead,
  generateDrinkingSessionId,
  getEntrySource,
  getSharedSessionCopies,
  getStoredSession,
  hasRoomForDrink,
  hasRoomForEntries,
  isSessionStored,
  isSharedSessionId,
  liveBufferApplier,
  removeSessionEntry,
  sendSessionDelete,
  sendSessionOps,
  sessionWriteAckData,
  setSessionTimes,
  sharedSessionApplier,
  openFriendDrinkingSessions,
  openOlderFriendSessions,
  openOwnDrinkingSessions,
  readFullSessionHistory,
  navigateToEditSessionScreen,
  navigateToOngoingSessionScreen,
  removeDrinkingSessionData,
  resendUnsyncedSessionWrites,
  restoreLiveSession,
  resyncSessionAfterPhotoUpload,
  saveDrinkingSessionData,
  setIsCreatingNewSession,
  sendPendingLiveSessionSave,
  startLiveDrinkingSession,
  syncLocalLiveSessionData,
  updateBlackout,
  updateDrinks,
  updateCaption,
  updateNote,
  updateSessionName,
  updateSessionVisibility,
  updateLocalData,
  updateLocalSessionDataAndNavigate,
  updateSessionDate,
  updateTimezone,
  getNewSessionToEdit,
  hasPendingSessionWrite,
  holdForEditing,
};
export type {PatchApplier, SharedSessionCopies};
