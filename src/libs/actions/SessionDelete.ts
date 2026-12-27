import {AccessibilityInfo} from 'react-native';
import Onyx from 'react-native-onyx';
import Str from '@libs/common/str';
import {getOwnDayStartHour} from '@libs/DayBoundary';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import getPlatform from '@libs/getPlatform';
import Log from '@libs/Log';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import {getSessionDisplayName} from '@libs/SessionName';
import {
  isSharedSession,
  isSharedSessionsEnabled,
} from '@libs/SharedSessionUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  DrinkingSessionId,
  HeldSessionDelete,
} from '@src/types/onyx';
import * as DS from './DrinkingSession';
import * as SharedSessionOps from './SharedSessionOps';

/**
 * Deleting a finished session, with a few seconds to take it back.
 *
 * The server deletes for good at once, so the request is held here until the
 * time to undo it is up. Until then nothing about the session changes: the
 * delete is only a record under `HELD_SESSION_DELETE`, and everything that
 * shows sessions leaves that one out (`useCachedDrinkingSessions`). So there's
 * nothing for an undo to put back, and nothing for a late read to undo: a
 * snapshot that lands in the meantime may carry the session, and it stays
 * hidden. From the moment the request is in the queue, its own `rebaseData`
 * does that job.
 *
 * What ends the wait:
 * - the time is up (`UNDO_WINDOW_MS`, longer with a screen reader on or while
 *   the user is at the offer);
 * - another session is deleted: only one at a time can be undone;
 * - the app goes to the background (not on the web), or the user signs out;
 * - the app was closed before any of that: the next launch sends it.
 *
 * Offline, the request joins the queue like any other write.
 *
 * A shared session goes the same way, only what is deleted is the user's own
 * copy of it (`SharedSessionOps.deleteSharedSessionCopy`). It may still be
 * running, since deleting it leaves it first.
 */

/** Tells this run of the app from an earlier one, or from another tab. */
const RUN_ID = Str.guid();

/** What this run is holding. The stored copy follows it. */
let held: HeldSessionDelete | undefined;

/**
 * The running shared session taken out of the live buffer for the held delete,
 * for an undo to put back. Gone with the app, and so is the undo.
 */
let heldLiveSession: DrinkingSession | undefined;

let undoWindowMs: number = CONST.SESSION.UNDO_WINDOW_MS;
let undoWindowTimer: ReturnType<typeof setTimeout> | undefined;

/** Whether the record is one this run holds, so one the user can still undo. */
function isHeldByThisRun(record: HeldSessionDelete): boolean {
  return record.runID === RUN_ID;
}

/** Give the user this long from now. */
function setUndoWindowTimer(ms: number): void {
  clearTimeout(undoWindowTimer);
  if (!held) {
    return;
  }
  undoWindowTimer = setTimeout(sendHeldSessionDelete, ms);
}

/** Start the clock, from the beginning if it was running. */
function startUndoWindow(): void {
  setUndoWindowTimer(undoWindowMs);
}

/**
 * Give the user longer while they're at the offer. Not for as long as they stay
 * there: a pointer left on it must not hold the delete back for good.
 */
function extendUndoWindow(): void {
  setUndoWindowTimer(CONST.SESSION.UNDO_WINDOW_EXTENDED_MS);
}

/** Stop holding the delete, whatever happens to it next. */
function release(): HeldSessionDelete | undefined {
  const released = held;
  held = undefined;
  heldLiveSession = undefined;
  clearTimeout(undoWindowTimer);
  return released;
}

/** Put the delete in the request queue. */
function send({userID, sessionId}: HeldSessionDelete): void {
  if (getFirebaseAuth().currentUser?.uid !== userID) {
    Log.warn('[SessionDelete] Dropped a delete held for another account');
    return;
  }
  if (DS.isSharedSessionId(sessionId)) {
    SharedSessionOps.deleteSharedSessionCopy(sessionId);
    return;
  }
  DS.sendSessionDelete(userID, sessionId);
}

/** Send the delete that's being held, if there is one. */
function sendHeldSessionDelete(): void {
  const released = release();
  if (!released) {
    return;
  }
  send(released);
  // Last, so that a kill in between sends the delete twice, not never. The
  // second one finds nothing to delete.
  Onyx.merge(ONYXKEYS.HELD_SESSION_DELETE, null);
}

/**
 * A screen reader user needs longer to get to the offer. The web can't tell
 * (react-native-web always says one is on), so there they only get longer once
 * the offer has the focus.
 */
function extendForScreenReader(record: HeldSessionDelete): void {
  if (getPlatform() === CONST.PLATFORM.WEB) {
    return;
  }
  AccessibilityInfo.isScreenReaderEnabled()
    .then(isEnabled => {
      if (!isEnabled || held !== record) {
        return;
      }
      undoWindowMs = CONST.SESSION.UNDO_WINDOW_EXTENDED_MS;
      startUndoWindow();
    })
    .catch(() => {});
}

/**
 * Delete a finished session that has been saved, or the user's copy of a shared
 * one. It's gone from every screen at once, and for good when the time to undo
 * it is up.
 */
function holdSessionDelete(
  sessionId: DrinkingSessionId,
  session: DrinkingSession,
): void {
  const userID = getFirebaseAuth().currentUser?.uid;
  if (!userID) {
    Log.warn('[SessionDelete] No signed-in user to delete a session for');
    return;
  }
  // With shared sessions off there is no way to delete one, and a held one
  // would vanish from every screen only to come back.
  const isShared = isSharedSession(session) || DS.isSharedSessionId(sessionId);
  if (isShared && !isSharedSessionsEnabled()) {
    Log.warn('[SessionDelete] Not deleting a shared session', {sessionId});
    return;
  }
  if (held?.sessionId === sessionId) {
    return;
  }
  const previous = release();
  if (previous) {
    send(previous);
  }

  const record: HeldSessionDelete = {
    userID,
    sessionId,
    sessionName: getSessionDisplayName(session, getOwnDayStartHour()),
    runID: RUN_ID,
  };
  held = record;
  const live = isShared
    ? DS.getSharedSessionCopies(sessionId)?.live
    : undefined;
  heldLiveSession = live?.ongoing ? live : undefined;
  // A merge, because Onyx applies merges in order: this way the previous
  // session is out of the snapshot before this record stops hiding it.
  Onyx.merge(ONYXKEYS.HELD_SESSION_DELETE, record);
  DS.clearLiveBufferOf(sessionId);

  undoWindowMs = CONST.SESSION.UNDO_WINDOW_MS;
  startUndoWindow();
  extendForScreenReader(record);
}

/**
 * Take the delete back. The session was never touched, so it's just there. One
 * that was running goes back to being the live one.
 */
function undoSessionDelete(): void {
  const live = heldLiveSession;
  if (!release()) {
    return;
  }
  Onyx.merge(ONYXKEYS.HELD_SESSION_DELETE, null);
  if (live?.id) {
    DS.restoreLiveSession(live, live.id);
  }
}

/**
 * Send a delete that an earlier run of the app was holding when it was closed.
 * One this run holds is left alone.
 */
function sendLeftoverSessionDelete(leftover: HeldSessionDelete): void {
  if (held || isHeldByThisRun(leftover)) {
    return;
  }
  send(leftover);
  Onyx.merge(ONYXKEYS.HELD_SESSION_DELETE, null);
}

/**
 * Send the delete before the user signs out, and give it a moment to arrive:
 * signing out empties the request queue. Offline it's lost with the rest of
 * the queue, and the session is still there after the next sign-in.
 */
async function sendHeldSessionDeleteBeforeSignOut(): Promise<void> {
  if (!held) {
    return;
  }
  sendHeldSessionDelete();
  await Promise.race([
    SequentialQueue.waitForIdle(),
    new Promise(resolve => {
      setTimeout(resolve, CONST.SESSION.UNDO_SIGN_OUT_WAIT_MS);
    }),
  ]);
}

/**
 * Forget the delete without sending it. For when the user is already signed
 * out, by another tab for example: it must not go out under the next account,
 * nor later, when its session is on screen again.
 */
function forgetHeldSessionDelete(): void {
  release();
}

export {
  extendUndoWindow,
  forgetHeldSessionDelete,
  holdSessionDelete,
  isHeldByThisRun,
  sendHeldSessionDelete,
  sendHeldSessionDeleteBeforeSignOut,
  sendLeftoverSessionDelete,
  startUndoWindow,
  undoSessionDelete,
};
