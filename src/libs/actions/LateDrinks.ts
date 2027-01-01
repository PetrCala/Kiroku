import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import generatePushID from '@libs/generatePushID';
import type {LateDrinkOffer} from '@libs/LateDrinks';
import Log from '@libs/Log';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import * as DS from './DrinkingSession';
import {dismissSessionOpRejection} from './SharedSessionOps';

/** The refusals already answered, so a second tap can't save the drinks twice. */
const answeredOpIds = new Set<string>();

/** Mark an offer as answered. `false` when it was already. */
function answer({opIds}: LateDrinkOffer): boolean {
  if (opIds.some(opId => answeredOpIds.has(opId))) {
    return false;
  }
  opIds.forEach(opId => answeredOpIds.add(opId));
  return true;
}

/** The answer came to nothing, so the offer stands. */
function takeBackAnswer({opIds}: LateDrinkOffer): void {
  opIds.forEach(opId => answeredOpIds.delete(opId));
}

/**
 * Keep the drinks a shared session no longer takes as a session of the user's
 * own (RFC §6), from the first of them to the last. It goes the way of any
 * session entered after the fact, so it is closed from the start and leaves a
 * live session alone.
 *
 * @returns The new session's id, or `undefined` when nothing was saved
 */
async function saveLateDrinks(
  offer: LateDrinkOffer,
): Promise<DrinkingSessionId | undefined> {
  const user = getFirebaseAuth().currentUser;
  const first = offer.drinks.at(0);
  const last = offer.drinks.at(-1);
  if (!user || !first || !last) {
    Log.warn('[LateDrinks] Nothing to save, or nobody to save it for');
    return undefined;
  }
  if (!answer(offer)) {
    return undefined;
  }
  const entries: SessionEntries = Object.fromEntries(
    offer.drinks.map(drink => [
      generatePushID(),
      {
        ...drink,
        author_uid: user.uid,
        target_uid: user.uid,
        created_at: drink.ts,
      },
    ]),
  );
  // The times were read in the shared session's timezone, so it keeps that.
  const copies = DS.getSharedSessionCopies(offer.sessionId);
  let sessionId: DrinkingSessionId | undefined;
  try {
    const {id, ...session} = await DS.getNewSessionToEdit(
      user,
      new Date(first.ts),
      copies?.shared?.timezone ?? copies?.stored?.timezone,
      CONST.SESSION.OPENED_FROM.LATE_DRINKS,
      false,
    );
    if (id) {
      await DS.saveDrinkingSessionData(
        user.uid,
        {...session, end_time: last.ts, entries},
        id,
        ONYXKEYS.EDIT_SESSION_DATA,
        false,
      );
    }
    sessionId = id;
  } catch (error) {
    Log.warn('[LateDrinks] The drinks were not saved', {error: String(error)});
  }
  if (!sessionId) {
    takeBackAnswer(offer);
    return undefined;
  }
  // Last, so that a kill in between offers the drinks twice, not never.
  offer.opIds.forEach(dismissSessionOpRejection);
  return sessionId;
}

/** Drop the drinks for good. Nothing else on the device or the server has them. */
function discardLateDrinks(offer: LateDrinkOffer): void {
  if (!answer(offer)) {
    return;
  }
  offer.opIds.forEach(dismissSessionOpRejection);
}

export {discardLateDrinks, saveLateDrinks};
