import Onyx from 'react-native-onyx';
import Str from '@libs/common/str';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import Log from '@libs/Log';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {isSharedSessionsEnabled} from '@libs/SharedSessionUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId, HeldDrinkRemoval} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import * as DS from './DrinkingSession';
import * as JoinedRounds from './JoinedRounds';
import * as SharedSessionOps from './SharedSessionOps';

/**
 * Removing a round from a live shared session, or the user's own drink in one,
 * with a few seconds to take it back. The same for a round's drink in the user's
 * own session, when that is joined with others' (`actions/JoinedRounds`).
 *
 * No op brings a removed drink back, and logging a round again would not give
 * back what was there: each person's own count, serving and time, a second
 * drink someone claimed, the drink of someone who has left since. So the
 * removal is held here, the way a session's delete is (`SessionDelete`), and
 * sent once the offer to undo is gone. Until then the drinks are untouched and
 * the session screen leaves them out (`withoutHeldDrinks`), so an undo has
 * nothing to put back, and a read that lands meanwhile can't show them again.
 *
 * What ends the wait:
 * - the offer lapses or another one replaces it, or the session screen closes
 *   (`useSessionUndo`, which has the clock);
 * - the user ends the session;
 * - the app goes to the background (not on the web);
 * - the app was closed before any of that: the next launch sends it.
 */

/** Tells this run of the app from an earlier one, or from another tab. */
const RUN_ID = Str.guid();

/**
 * How long a removal from a joined session waits for its drink to turn up. It's
 * there moments after a launch, or once the server has answered.
 */
const LEFTOVER_LIFETIME_MS = 24 * 60 * 60 * 1000;

/** What this run is holding. The stored copy follows it. */
let held: HeldDrinkRemoval | undefined;

/** Stop holding a removal: the one named, or whichever it is. */
function release(id?: string): HeldDrinkRemoval | undefined {
  if (!held || (id !== undefined && held.id !== id)) {
    return undefined;
  }
  const released = held;
  held = undefined;
  return released;
}

/**
 * Put the removal in the request queue.
 *
 * @returns Whether it's dealt with. Not while a joined session's drink isn't on
 *   this device: nothing was sent then, and the record of it has to stay.
 */
function send({
  userID,
  sessionId,
  entryIds,
  joinedRemoval,
}: HeldDrinkRemoval): boolean {
  if (getFirebaseAuth().currentUser?.uid !== userID) {
    Log.warn('[DrinkRemoval] Dropped a removal held for another account');
    return true;
  }
  if (joinedRemoval) {
    if (!entryIds.every(id => JoinedRounds.hasRoundDrink(sessionId, id))) {
      return false;
    }
    const remove =
      joinedRemoval === 'round'
        ? JoinedRounds.removeRound
        : JoinedRounds.removeOwnRoundDrink;
    entryIds.forEach(entryId => remove(sessionId, entryId));
    return true;
  }
  SharedSessionOps.removeSharedEntries(sessionId, entryIds);
  return true;
}

/** Hold a removal until its offer to undo is gone, and send the one before. */
function hold(removal: Omit<HeldDrinkRemoval, 'userID' | 'runID'>): void {
  const userID = getFirebaseAuth().currentUser?.uid;
  if (!userID) {
    Log.warn('[DrinkRemoval] No signed-in user to remove drinks for');
    return;
  }
  const previous = release();
  if (previous) {
    send(previous);
  }
  held = {...removal, userID, runID: RUN_ID};
  // A merge, because Onyx applies merges in order: this way the previous
  // drinks are marked removed before this record stops hiding them.
  Onyx.merge(ONYXKEYS.HELD_DRINK_REMOVAL, {
    ...held,
    // The one before may have had them.
    joinedRemoval: held.joinedRemoval ?? null,
    removedAt: held.removedAt ?? null,
  });
}

/**
 * Remove drinks from a live shared session. They're gone from the screen at
 * once, and for good when the offer to undo it is gone.
 *
 * @param id The round, or the one drink, as the offer to undo names it
 */
function holdDrinkRemoval(
  sessionId: DrinkingSessionId,
  id: string,
  entryIds: SessionEntryId[],
): void {
  hold({id, sessionId, entryIds});
}

/**
 * Remove a round's drink from the user's own live session, the same way.
 *
 * @param joinedRemoval Whether only this drink goes, or everybody's of the round
 */
function holdJoinedDrinkRemoval(
  sessionId: DrinkingSessionId,
  entryId: SessionEntryId,
  joinedRemoval: 'own' | 'round',
): void {
  hold({
    id: entryId,
    sessionId,
    entryIds: [entryId],
    joinedRemoval,
    removedAt: Date.now(),
  });
}

/** Whether a drink is on its way out: off the screen, and only held for the undo. */
function isHeldDrink(entryId: SessionEntryId): boolean {
  return !!held?.entryIds.includes(entryId);
}

/** Send the removal that's being held, if there is one (and it's `id`). */
function sendHeldDrinkRemoval(id?: string): void {
  const released = release(id);
  // One that couldn't be sent stays for the next launch.
  if (!released || !send(released)) {
    return;
  }
  // Last, so that a kill in between sends the removal twice, not never.
  Onyx.merge(ONYXKEYS.HELD_DRINK_REMOVAL, null);
}

/** Take the removal back. The drinks were never touched, so they're just there. */
function undoDrinkRemoval(id: string): void {
  if (!release(id)) {
    return;
  }
  Onyx.merge(ONYXKEYS.HELD_DRINK_REMOVAL, null);
}

/**
 * Send a removal that an earlier run of the app was holding when it was closed.
 * It needs the session, which may not be read from storage yet.
 *
 * @param areSessionsRead Whether the user's sessions, the live one too, have
 *   been read from storage
 * @returns Whether it's dealt with. If not, try again when the session is there.
 */
function sendLeftoverDrinkRemoval(
  leftover: HeldDrinkRemoval,
  areSessionsRead: boolean,
): boolean {
  if (leftover.runID === RUN_ID) {
    return true;
  }
  if (leftover.joinedRemoval) {
    return sendJoinedLeftover(leftover, areSessionsRead);
  }
  if (held) {
    return true;
  }
  if (
    !isSharedSessionsEnabled() ||
    !DS.getSharedSessionCopies(leftover.sessionId)?.shared
  ) {
    return false;
  }
  send(leftover);
  Onyx.merge(ONYXKEYS.HELD_DRINK_REMOVAL, null);
  return true;
}

/**
 * The same from a joined session. The session being there isn't enough: a round
 * that never got out is only in the live copy of it, and without the drink there
 * is nothing to say what to remove. So it waits for the drink. After a day it's
 * given up on, but never before the sessions have been read.
 */
function sendJoinedLeftover(
  leftover: HeldDrinkRemoval,
  areSessionsRead: boolean,
): boolean {
  if (!send(leftover)) {
    const {removedAt = 0} = leftover;
    if (!areSessionsRead || Date.now() - removedAt < LEFTOVER_LIFETIME_MS) {
      return false;
    }
    Log.info('[DrinkRemoval] Gave up on a drink that never turned up');
  }
  // Another removal has the record's place by now.
  if (!held) {
    Onyx.merge(ONYXKEYS.HELD_DRINK_REMOVAL, null);
  }
  return true;
}

/**
 * Forget the removal without sending it, once the user is signed out: it must
 * not go out under the next account. Only the end of the login may do this. The
 * signed-in screens also come down while the user stays signed in (a render
 * crash, a forced update), and a removal forgotten then would leave its drinks
 * hidden here and still in the session for everyone else.
 */
function forgetHeldDrinkRemoval(): void {
  release();
}

/**
 * Put back a drink just removed from a past session that is being edited. That
 * removal waits for Save, so there is nothing to send and nothing to hold: the
 * same drink returns to the edit, still in its round.
 *
 * @returns Whether the session is one being edited
 */
function restoreEditedDrink(
  sessionId: DrinkingSessionId,
  {id, ...entry}: SessionEntryWithId,
): boolean {
  const session = DSUtils.getDrinkingSessionData(sessionId);
  if (
    !session ||
    DSUtils.getDrinkingSessionOnyxKey(sessionId) !== ONYXKEYS.EDIT_SESSION_DATA
  ) {
    return false;
  }
  DSUtils.setLocalSessionCache(ONYXKEYS.EDIT_SESSION_DATA, {
    ...session,
    entries: {...session.entries, [id]: entry},
  });
  Onyx.merge(ONYXKEYS.EDIT_SESSION_DATA, {
    entries: {[id]: {deleted: null, edited_at: entry.edited_at ?? null}},
  });
  return true;
}

export {
  forgetHeldDrinkRemoval,
  holdDrinkRemoval,
  holdJoinedDrinkRemoval,
  isHeldDrink,
  restoreEditedDrink,
  sendHeldDrinkRemoval,
  sendLeftoverDrinkRemoval,
  undoDrinkRemoval,
};
