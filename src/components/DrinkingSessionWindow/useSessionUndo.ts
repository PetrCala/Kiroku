import {useEffect, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import type {SessionRound} from '@libs/SessionRounds';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import * as DS from '@userActions/DrinkingSession';
import * as JoinedRounds from '@userActions/JoinedRounds';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSessionId, DrinkKey} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';

/** What just happened on the session screen that one tap can take back. */
type UndoOffer =
  /** The user removed one drink. `isHeld` when it is only sent once the offer
   *  is gone, as a round's removal always is (`actions/DrinkRemoval`). */
  | {
      kind: 'drinkRemoved';
      id: string;
      entry: SessionEntryWithId;
      isHeld?: boolean;
    }
  /** The user took one drink off an entry that stands for more than one.
   *  `entry` is as it was before. */
  | {kind: 'drinkCountReduced'; id: string; entry: SessionEntryWithId}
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
      /** Logged in a joined session, where `id` is the user's own drink */
      isJoined?: boolean;
    }
  /** The user removed a whole round */
  | {kind: 'roundRemoved'; id: string; round: SessionRound}
  /** The same in a joined session, by the user's own drink of the round */
  | {kind: 'joinedRoundRemoved'; id: string; entry: SessionEntryWithId}
  /** The user's round went over their own limit, so nothing was logged. There
   *  is nothing to take back: the line only says why. */
  | {kind: 'roundRefused'; id: string}
  /** The same for a drink the user wanted to claim */
  | {kind: 'claimRefused'; id: string}
  /** The same for a drink that undo had no room to bring back */
  | {kind: 'undoRefused'; id: string};

type SessionUndo = {
  /** The offer that is up, or `null` when there is nothing to undo */
  offer: UndoOffer | null;

  /** Put an offer up. It replaces the one before it. */
  setOffer: (offer: UndoOffer) => void;

  /** Take back what `offer` is about */
  undo: (offer: UndoOffer) => void;
};

/** Whether what the offer is about is only sent once the offer is gone. */
function isHeldRemoval(offer: UndoOffer): boolean {
  return (
    offer.kind === 'roundRemoved' ||
    offer.kind === 'joinedRoundRemoved' ||
    (offer.kind === 'drinkRemoved' && !!offer.isHeld)
  );
}

/**
 * The session screen's one offer to undo: what it is about, for as long as it
 * is up (a few seconds, after which it lapses on its own), and what taking it
 * does.
 *
 * The one clock lives here and not with what shows the offer. The offer moves
 * between the screen and the sheet of every drink, and it has the same time
 * left wherever it is shown. A removal that is held back for the undo is sent
 * when its offer goes, whatever ends it: the time, a newer offer, or the screen
 * closing.
 *
 * @param sessionId The session on screen
 * @param onRestored Called with a drink that undo brought back
 * @param shouldExplainRefusal Whether to say so when the session has no room for
 *   the drink any more (one-tap logging)
 */
function useSessionUndo(
  sessionId: DrinkingSessionId,
  onRestored: (entryId: SessionEntryId) => void,
  shouldExplainRefusal = false,
): SessionUndo {
  const preferences = useCurrentUserPreferences();
  const [offer, setOffer] = useState<UndoOffer | null>(null);
  const [heldRemoval] = useOnyx(ONYXKEYS.HELD_DRINK_REMOVAL);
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

  const heldOfferId = offer && isHeldRemoval(offer) ? offer.id : undefined;
  useEffect(() => {
    if (!heldOfferId) {
      return;
    }
    // Finds nothing left to send after an undo.
    return () => DrinkRemoval.sendHeldDrinkRemoval(heldOfferId);
  }, [heldOfferId]);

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

  // Drinks can have taken the room since. A type the user counts as nothing
  // always fits.
  const hasRoomFor = ({key}: SessionEntryWithId, amount: number) =>
    !preferences?.drinks_to_units?.[key] ||
    DS.hasRoomForDrink(DSUtils.getDrinkingSessionData(sessionId), key, amount);

  const refuse = (entry: SessionEntryWithId, amount: number) => {
    if (!shouldExplainRefusal || hasRoomFor(entry, amount)) {
      return;
    }
    setOffer({kind: 'undoRefused', id: String(Date.now())});
  };

  // The one drink goes back onto the entry it came off. Another device can have
  // changed the entry meanwhile, or removed it, and then it's a drink again.
  const restoreCount = (entry: SessionEntryWithId) => {
    const session = DSUtils.getDrinkingSessionData(sessionId);
    const current = session ? session.entries?.[entry.id] : entry;
    if (!current || current.deleted) {
      return restoreDrink({...entry, count: 1})?.entryId;
    }
    // An edit isn't held to the limit by itself.
    if (!hasRoomFor(entry, 1)) {
      return undefined;
    }
    DS.editSessionEntry(sessionId, entry.id, {
      count: session ? current.count + 1 : entry.count,
    });
    return entry.id;
  };

  const undo = (taken: UndoOffer) => {
    setOffer(null);
    switch (taken.kind) {
      case 'drinkRemoved': {
        if (taken.isHeld) {
          DrinkRemoval.undoDrinkRemoval(taken.id);
          onRestored(taken.entry.id);
          return;
        }
        // A new drink can't join the round this one was in.
        if (
          taken.entry.round_id &&
          DrinkRemoval.restoreEditedDrink(sessionId, taken.entry)
        ) {
          onRestored(taken.entry.id);
          return;
        }
        const restored = restoreDrink(taken.entry);
        if (restored) {
          onRestored(restored.entryId);
        } else {
          refuse(taken.entry, taken.entry.count);
        }
        return;
      }
      case 'drinkCountReduced': {
        const restoredId = restoreCount(taken.entry);
        if (restoredId) {
          onRestored(restoredId);
        } else {
          refuse(taken.entry, 1);
        }
        return;
      }
      case 'roundRemoved':
        DrinkRemoval.undoDrinkRemoval(taken.id);
        onRestored(taken.round.drink.id);
        return;
      case 'joinedRoundRemoved':
        DrinkRemoval.undoDrinkRemoval(taken.id);
        onRestored(taken.entry.id);
        return;
      case 'roundAdded':
        if (taken.isJoined) {
          JoinedRounds.removeRound(sessionId, taken.id);
          return;
        }
        SharedSessionOps.removeSharedEntries(sessionId, taken.entryIds);
        return;
      // The drink is nobody's now, so taking it back is claiming it.
      case 'drinkDeclined':
      case 'drinkGiven':
        SharedSessionOps.claimEntries(sessionId, [taken.entry.id]);
        onRestored(taken.entry.id);
        break;
      case 'roundRefused':
      case 'claimRefused':
      case 'undoRefused':
      default:
        break;
    }
  };

  // A held removal can be sent under the offer, when the app goes to the
  // background. There is nothing left to undo then.
  const canStillUndo = !heldOfferId || heldRemoval?.id === heldOfferId;

  return {offer: canStillUndo ? offer : null, setOffer, undo};
}

export default useSessionUndo;
export type {SessionUndo, UndoOffer};
