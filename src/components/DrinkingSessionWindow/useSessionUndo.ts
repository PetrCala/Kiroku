import {useEffect, useState} from 'react';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {getRoundTargetIDs, getUnclaimedCount} from '@libs/SessionRounds';
import type {SessionRound} from '@libs/SessionRounds';
import * as DS from '@userActions/DrinkingSession';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import type {DrinkingSessionId, DrinkKey} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';

/** What just happened on the session screen that one tap can take back. */
type UndoOffer =
  /** The user removed one drink */
  | {kind: 'drinkRemoved'; id: string; entry: SessionEntryWithId}
  /** The user said a drink someone else logged for them isn't theirs */
  | {kind: 'drinkDeclined'; id: string; entry: SessionEntryWithId}
  /** The user gave a drink of theirs to someone who isn't here yet */
  | {kind: 'drinkGiven'; id: string; entry: SessionEntryWithId}
  /** The user logged a round */
  | {
      kind: 'roundAdded';
      id: string;
      entryIds: SessionEntryId[];
      drinkKey: DrinkKey;
      count: number;
    }
  /** The user removed a whole round */
  | {kind: 'roundRemoved'; id: string; round: SessionRound};

type SessionUndo = {
  /** The offer that is up, or `null` when there is nothing to undo */
  offer: UndoOffer | null;

  /** Put an offer up. It replaces the one before it. */
  setOffer: (offer: UndoOffer) => void;

  /** Take back what `offer` is about */
  undo: (offer: UndoOffer) => void;
};

/**
 * The session screen's one offer to undo: what it is about, for as long as it
 * is up (a few seconds, after which it lapses on its own), and what taking it
 * does.
 *
 * The one clock lives here and not with what shows the offer. The offer moves
 * between the screen and the sheet of every drink, and it has the same time
 * left wherever it is shown.
 *
 * @param sessionId The session on screen
 * @param onRestored Called with a drink that undo brought back
 */
function useSessionUndo(
  sessionId: DrinkingSessionId,
  onRestored: (entryId: SessionEntryId) => void,
): SessionUndo {
  const preferences = useCurrentUserPreferences();
  const [offer, setOffer] = useState<UndoOffer | null>(null);
  const offerKey = offer ? `${offer.kind}-${offer.id}` : null;

  useEffect(() => {
    if (!offerKey) {
      return;
    }
    // Armed once per offer: a newer one starts the window over.
    const timer = setTimeout(
      () => setOffer(null),
      CONST.SESSION.UNDO_WINDOW_MS,
    );
    return () => clearTimeout(timer);
  }, [offerKey]);

  // There is no op that revives a removed drink, so undo logs it again: same
  // type, serving, count and time, under a new id. It goes through the action
  // directly, not `useAddDrinks`, which would tag an old drink with where the
  // user is standing now.
  const restoreDrink = (entry: SessionEntryWithId) =>
    DS.addSessionEntry(sessionId, {
      drinkKey: entry.key,
      amount: entry.count,
      drinksToUnits: preferences?.drinks_to_units,
      ts: entry.ts,
      volume_ml: entry.volume_ml,
      abv: entry.abv,
    });

  // The same for a whole round: one drink for each person who had one, and as
  // many for nobody yet as there were.
  const restoreRound = (round: SessionRound) =>
    SharedSessionOps.addRound(sessionId, {
      drinkKey: round.drink.key,
      ts: round.drink.ts,
      volume_ml: round.drink.volume_ml,
      abv: round.drink.abv,
      targets: getRoundTargetIDs(round),
      unclaimedCount: getUnclaimedCount(round),
    });

  const undo = (taken: UndoOffer) => {
    setOffer(null);
    switch (taken.kind) {
      case 'drinkRemoved': {
        const restored = restoreDrink(taken.entry);
        if (restored) {
          onRestored(restored.entryId);
        }
        return;
      }
      case 'roundRemoved': {
        const restored = restoreRound(taken.round);
        const firstEntryId = restored?.entryIds.at(0);
        if (firstEntryId) {
          onRestored(firstEntryId);
        }
        return;
      }
      case 'roundAdded':
        SharedSessionOps.removeSharedEntries(sessionId, taken.entryIds);
        return;
      // The drink is nobody's now, so taking it back is claiming it.
      case 'drinkDeclined':
      case 'drinkGiven':
        SharedSessionOps.claimEntries(sessionId, [taken.entry.id]);
        onRestored(taken.entry.id);
        break;
      default:
        break;
    }
  };

  return {offer, setOffer, undo};
}

export default useSessionUndo;
export type {SessionUndo, UndoOffer};
