import type {
  DrinkingSessionId,
  RecapDraft,
  RecapDrink,
  RecapQuestion,
} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import type {RecapDrinkCheck, RecapNow, RecapResult} from '@libs/MorningRecap';

/** Stub: the signatures below are the contract, the bodies come next. */
function notBuilt(...args: unknown[]): never {
  throw new Error(`Morning recap: not built yet (${args.length})`);
}

/**
 * Start a draft for this session, or go on with the one it has. For when the
 * recap opens.
 */
function openRecapDraft(sessionId: DrinkingSessionId): void {
  notBuilt(sessionId);
}

/**
 * One tap on a chip. The drink gets its final id here. Nothing is added unless
 * the answer is `ok`, however fast the taps come.
 */
function addRecapDrink(
  question: RecapQuestion,
  drink: Pick<RecapDrink, 'key' | 'volume_ml' | 'abv'>,
): RecapDrinkCheck {
  return notBuilt(question, drink);
}

/** Take an added drink back. */
function takeBackRecapDrink(id: SessionEntryId): void {
  notBuilt(id);
}

/** Remember where the user is. */
function setRecapStep(step: number): void {
  notBuilt(step);
}

/**
 * Forget the draft without writing anything. For a session that turned out not
 * to be running, once the user has read that.
 */
function discardRecapDraft(): void {
  notBuilt();
}

/**
 * The only thing in the recap that writes to the session
 * (docs/morning-recap.md, 7). With `shouldEnd` it's "Save and end the session",
 * without it the cross: the drinks are kept and the session goes on.
 *
 * `now` is the one the times on screen were worked out with, so that what is
 * saved is what was shown.
 *
 * Safe to call twice, also after the app was closed halfway through.
 */
function finishRecap(
  draft: RecapDraft,
  options: {shouldEnd: boolean; now: RecapNow},
): Promise<RecapResult> {
  return notBuilt(draft, options);
}

/** The bar on Home has been seen, tapped or timed out. */
function clearRecapEndedNight(): void {
  notBuilt();
}

export {
  addRecapDrink,
  clearRecapEndedNight,
  discardRecapDraft,
  finishRecap,
  openRecapDraft,
  setRecapStep,
  takeBackRecapDrink,
};
