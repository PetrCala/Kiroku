import Onyx from 'react-native-onyx';
import type {OnyxCollection} from 'react-native-onyx';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import Log from '@libs/Log';
import Navigation from '@libs/Navigation/Navigation';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {getClaimableEntries} from '@libs/SharedSessionRights';
import * as DrinkingSession from '@userActions/DrinkingSession';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {
  DrinkingSession as DrinkingSessionType,
  DrinkingSessionId,
  SharedSession,
} from '@src/types/onyx';

/**
 * Getting into a session on this device: the joiner's own session is let settle
 * before the server is asked for anything, and the session they end up in is
 * then opened in the live buffer, which the sync rule would never do by itself.
 */

// The shared sessions this device holds whole, to know whether a session just
// joined has drinks waiting to be claimed.
let sharedSessions: OnyxCollection<SharedSession> | undefined;
// eslint-disable-next-line rulesdir/no-onyx-connect -- module-scope action-layer wiring; the join flow reads this once it is done, with no React context to hang a useOnyx on
Onyx.connect({
  key: ONYXKEYS.COLLECTION.SHARED_SESSION,
  waitForCollectionCallback: true,
  callback: value => {
    sharedSessions = value ?? undefined;
  },
});

/** The joined session, and whether it is open in the live buffer now. */
type JoinResult = {sessionId: DrinkingSessionId; isOpen: boolean};

/**
 * Thrown before anything is sent when the session the joiner is in can't be
 * moved or left yet: some of its drinks have not reached the server, and
 * joining now would leave them behind.
 */
class OwnSessionStillSavingError extends Error {
  constructor() {
    super('The own live session still has unsent writes');
    this.name = 'OwnSessionStillSavingError';
  }
}

/**
 * How long to wait for the joiner's own slice of the session to land in the
 * cache. It comes with the join's answer, or right after it when the client
 * first has to catch up on updates it missed.
 */
const OWN_SLICE_TIMEOUT_MS = 15 * 1000;

/** How long the joiner's own session gets to send what it has queued. */
const OWN_WRITES_TIMEOUT_MS = 10 * 1000;

/**
 * Let this device's writes to the joiner's own live session reach the server
 * before the join: a save still on its debounce goes out now, the request
 * queue is started, and it gets up to `timeoutMs` to deliver what it holds for
 * the session. Resolves with whether nothing for the session is left unsent.
 * Offline, the queue can't drain, so this resolves `false` once the time is
 * up.
 */
async function settleOwnSessionWrites(
  sessionId: DrinkingSessionId,
  timeoutMs = OWN_WRITES_TIMEOUT_MS,
): Promise<boolean> {
  if (!DrinkingSession.sendPendingLiveSessionSave(sessionId)) {
    return true;
  }
  SequentialQueue.flush();
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    SequentialQueue.waitForIdle(),
    new Promise<void>(resolve => {
      timer = setTimeout(resolve, timeoutMs);
    }),
  ]);
  clearTimeout(timer);
  return !DrinkingSession.hasPendingSessionWrite(sessionId);
}

/**
 * The newest server update this client has applied, read once Onyx has it
 * loaded. After a join resolves, that is the join's own answer or later.
 */
function readLastAppliedUpdateID(): Promise<number | undefined> {
  return new Promise(resolve => {
    let isDone = false;
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
      callback: value => {
        if (isDone) {
          return;
        }
        isDone = true;
        Onyx.disconnect(connection);
        resolve(typeof value === 'number' && value > 0 ? value : undefined);
      },
    });
  });
}

/**
 * The signed-in user's own slice of `sessionId`
 * (`cachedDrinkingSessions[uid][sessionId]`), as soon as it is in the cache, or
 * `undefined` if it doesn't arrive within `timeoutMs`.
 *
 * Someone who comes back still has the ended copy of their earlier stay, marked
 * as left. That one isn't it.
 */
function waitForOwnSlice(
  userID: string,
  sessionId: DrinkingSessionId,
  timeoutMs = OWN_SLICE_TIMEOUT_MS,
): Promise<DrinkingSessionType | undefined> {
  return new Promise(resolve => {
    let isDone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.CACHED_DRINKING_SESSIONS,
      callback: value => {
        const slice = value?.[userID]?.[sessionId];
        if (isDone || !slice || slice.member_status) {
          return;
        }
        isDone = true;
        clearTimeout(timer);
        Onyx.disconnect(connection);
        resolve(slice);
      },
    });
    timer = setTimeout(() => {
      if (isDone) {
        return;
      }
      isDone = true;
      Onyx.disconnect(connection);
      resolve(undefined);
    }, timeoutMs);
  });
}

/** The user's own session `sessionId`, once it's here (`waitForOwnSlice`). */
function waitForOwnSession(
  sessionId: DrinkingSessionId,
): Promise<DrinkingSessionType | undefined> {
  const userID = getFirebaseAuth().currentUser?.uid;
  return userID
    ? waitForOwnSlice(userID, sessionId)
    : Promise.resolve(undefined);
}

/**
 * Put a session the user has just got into in the live buffer: a shared one
 * they are a member of, or one of their own that a join has started for them.
 * Resolves with whether it did: `false` when it never arrived or is no longer
 * live.
 */
async function openJoinedSession(
  sessionId: DrinkingSessionId,
): Promise<boolean> {
  const userID = getFirebaseAuth().currentUser?.uid;
  if (!userID) {
    return false;
  }
  const slice = await waitForOwnSlice(userID, sessionId);
  if (!slice?.ongoing) {
    Log.info('[SessionJoin] Joined session is not live here', false, {
      sessionId,
      hasSlice: !!slice,
    });
    return false;
  }
  const acknowledgedUpdateID = await readLastAppliedUpdateID();
  if (acknowledgedUpdateID === undefined) {
    // Without the stamp, a snapshot taken before the join can still clear
    // the buffer once; the next one puts the session back.
    Log.info('[SessionJoin] Opened without a write ack', false, {
      sessionId,
    });
  }
  await DrinkingSession.adoptLiveSession(
    slice,
    sessionId,
    acknowledgedUpdateID,
  );
  return true;
}

/**
 * Leave the join flow for the session: Home underneath, the live screen on
 * top, so Back from the session goes Home and not to a Join screen that
 * would only open it again. A session that is not live here (it ended right
 * then) is found on Home.
 *
 * When a shared session has drinks nobody has claimed yet, the claim screen
 * opens over the live screen: some of them may be the joiner's (RFC §7.4).
 */
function navigateToJoinedSession(
  sessionId: DrinkingSessionId,
  isOpen: boolean,
): void {
  Navigation.resetToHome();
  if (!isOpen) {
    return;
  }
  Navigation.navigate(ROUTES.DRINKING_SESSION_LIVE.getRoute(sessionId));
  const claimable = getClaimableEntries(
    sharedSessions?.[`${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`],
    getFirebaseAuth().currentUser?.uid,
  );
  if (claimable.length > 0) {
    // A frame later, once the live screen is up: of two screens asked for at
    // once only the later one opens, and Back would skip the session.
    requestAnimationFrame(() =>
      Navigation.navigate(ROUTES.DRINKING_SESSION_CLAIM.getRoute(sessionId)),
    );
  }
}

export {
  navigateToJoinedSession,
  openJoinedSession,
  OwnSessionStillSavingError,
  settleOwnSessionWrites,
  waitForOwnSession,
};
export type {JoinResult};
