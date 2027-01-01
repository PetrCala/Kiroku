import type {RoundProfiles} from '@hooks/useRoundProfiles';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import {isOwnPouredRound} from '@libs/JoinedSessionUtils';
import {isLaterEntry} from '@libs/SessionCapture';
import {getSessionEntriesOfType} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {isLoggedByOther} from '@libs/SessionRounds';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import * as DS from '@userActions/DrinkingSession';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import type {DrinkingSession, DrinkKey, SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {UndoOffer} from './useSessionUndo';

type DrinkRemovalParams = {
  /** The session the drinks are in */
  session: DrinkingSession;

  /** The whole shared session, when the session is shared */
  sharedSession?: SharedSession;

  /** The signed-in user */
  userID?: UserID;

  /** The people behind the rounds of a joined session. Absent when joined
   *  sessions are off. */
  roundProfiles?: RoundProfiles;

  /** Called right after a drink was removed or handed on, with the way to take
   *  that back. It has to be put up: some removals wait until it's gone. */
  onUndoOffer: (offer: UndoOffer) => void;
};

/**
 * Taking a drink out of the session on screen, with the offer to undo it: what
 * a swipe on a drink's row, the button in its sheet and a minus in one-tap
 * logging do.
 */
function useDrinkRemoval({
  session,
  sharedSession,
  userID,
  roundProfiles,
  onUndoOffer,
}: DrinkRemovalParams) {
  const isLive = !!session.ongoing;

  const removeDrink = (entry: SessionEntryWithId) => {
    // The same in a joined session: logged again, it would be a drink of the
    // user's own that says nothing of the round.
    if (
      isLive &&
      session.id &&
      roundProfiles &&
      (!!entry.poured_by || isOwnPouredRound(entry))
    ) {
      DrinkRemoval.holdJoinedDrinkRemoval(session.id, entry.id, 'own');
      onUndoOffer({kind: 'drinkRemoved', id: entry.id, entry, isHeld: true});
      return;
    }
    // Logging it again would put it outside its round, or make it the user's,
    // so its removal waits.
    const isHeld =
      isLive &&
      !!sharedSession &&
      (!!entry.round_id || entry.target_uid !== userID);
    if (isHeld && session.id) {
      DrinkRemoval.holdDrinkRemoval(session.id, entry.id, [entry.id]);
    } else {
      DS.removeSessionEntry(session.id, entry.id);
    }
    onUndoOffer({kind: 'drinkRemoved', id: entry.id, entry, isHeld});
  };

  // The drink stays in the session, as nobody's. `kind` is what the user said
  // about it: not mine, or meant for someone who isn't here yet.
  const handOnDrink = (
    entry: SessionEntryWithId,
    kind: 'drinkDeclined' | 'drinkGiven',
  ) => {
    if (!session.id) {
      return;
    }
    SharedSessionOps.declineEntry(session.id, entry.id);
    onUndoOffer({kind, id: entry.id, entry});
  };

  /**
   * Take one drink of a type away: the latest, by when it was had. An entry
   * that stands for more than one ("How many") only loses one of them.
   *
   * It reads the session as the last tap left it and not as it was drawn, so
   * that two quick taps take two drinks.
   */
  const removeLatestDrink = (drinkKey: DrinkKey) => {
    const latest = getSessionEntriesOfType(
      DSUtils.getDrinkingSessionData(session.id) ?? session,
      drinkKey,
    )
      .filter(entry => !DrinkRemoval.isHeldDrink(entry.id))
      .reduce<SessionEntryWithId | undefined>(
        (found, entry) =>
          !found || isLaterEntry(entry, found) ? entry : found,
        undefined,
      );
    if (!latest) {
      return;
    }
    if (latest.count > 1) {
      DS.editSessionEntry(session.id, latest.id, {count: latest.count - 1});
      onUndoOffer({
        kind: 'drinkCountReduced',
        // Taking another one off the same entry is another offer.
        id: `${latest.id}-${latest.count}`,
        entry: latest,
      });
      return;
    }
    if (isLive && isLoggedByOther(latest, sharedSession, userID)) {
      handOnDrink(latest, 'drinkDeclined');
      return;
    }
    removeDrink(latest);
  };

  return {removeDrink, handOnDrink, removeLatestDrink};
}

export default useDrinkRemoval;
export type {DrinkRemovalParams};
