import {useFirebase} from '@context/global/FirebaseContext';
import useAddDrinks from '@hooks/useAddDrinks';
import useAddJoinedRound from '@hooks/useAddJoinedRound';
import useAddRound from '@hooks/useAddRound';
import useJoinedSession from '@hooks/useJoinedSession';
import {getJoinedRoundTargets} from '@libs/JoinedSessionUtils';
import {getServingOverrides} from '@libs/SessionCapture';
import type {DrinkServing} from '@libs/SessionEntries';
import {getRoundTargets} from '@libs/SharedSessionRights';
import {hasRoomForDrink} from '@userActions/DrinkingSession';
import type {DrinkingSession, DrinkKey, SharedSession} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';

/** A round needs someone besides the user: alone, it would only be Add again. */
const MIN_ROUND_PEOPLE = 2;

/** What the session screen is told of what was logged. */
type DrinkLoggingCallbacks = {
  /** Called with the drink a tap just logged */
  onDrinkAdded?: (added: {entryId: SessionEntryId; drinkKey: DrinkKey}) => void;

  /** Called with the round a tap just logged, and how many drinks it was. Of a
   *  joined session's (`isJoined`) only the user's own drink is here. */
  onRoundAdded?: (added: {
    id: string;
    entryIds: SessionEntryId[];
    drinkKey: DrinkKey;
    count: number;
    isJoined?: boolean;
  }) => void;

  /** Called when a round would go over the user's own limit, so none was
   *  logged */
  onRoundRefused?: () => void;
};

type DrinkLoggingParams = DrinkLoggingCallbacks & {
  /** The session drinks are logged into */
  session: DrinkingSession;

  /**
   * The whole shared session, when the session is shared and this device
   * holds it: with someone else in it, rounds can be logged too.
   */
  sharedSession?: SharedSession;
};

/** Log one drink of a type at a serving, now. */
type LogDrink = (drinkKey: DrinkKey, serving: DrinkServing | undefined) => void;

/**
 * What the session screen's controls log: a drink for the user, and in a live
 * session with somebody else in it a round, which is the same drink for
 * everyone. Both the wheel's panel and the drink buttons go through here.
 */
function useDrinkLogging({
  session,
  sharedSession,
  onDrinkAdded,
  onRoundAdded,
  onRoundRefused,
}: DrinkLoggingParams): {
  /** How many people a round would be for now */
  roundCount: number;
  canLogRounds: boolean;
  addDrink: LogDrink;
  addRound: LogDrink;
} {
  const logDrinks = useAddDrinks(session);
  const logRound = useAddRound(session);
  const logJoinedRound = useAddJoinedRound(session);
  const joinedSession = useJoinedSession(session.joined_id);
  const {auth} = useFirebase();

  const isJoined = !sharedSession && !!joinedSession;
  const getTargets = () =>
    isJoined
      ? getJoinedRoundTargets(joinedSession, auth.currentUser?.uid ?? '')
      : getRoundTargets(sharedSession);
  const roundCount = session.ongoing ? getTargets().length : 0;

  const addDrink: LogDrink = (drinkKey, serving) => {
    const added = logDrinks(
      drinkKey,
      1,
      getServingOverrides(drinkKey, serving),
    );
    if (added?.entryId) {
      onDrinkAdded?.({entryId: added.entryId, drinkKey});
    }
  };

  const addRoundOfJoined = (
    drinkKey: DrinkKey,
    serving: DrinkServing | undefined,
  ) => {
    const added = logJoinedRound(
      drinkKey,
      getServingOverrides(drinkKey, serving),
    );
    if (!added) {
      return false;
    }
    if (added.targetIDs.length === 0) {
      // The others have ended theirs since the button was drawn.
      onDrinkAdded?.({entryId: added.entryId, drinkKey});
      return true;
    }
    onRoundAdded?.({
      id: added.entryId,
      entryIds: [added.entryId],
      drinkKey,
      count: added.targetIDs.length + 1,
      isJoined: true,
    });
    return true;
  };

  const addRoundOfShared = (
    drinkKey: DrinkKey,
    serving: DrinkServing | undefined,
  ) => {
    const added = logRound(drinkKey, getServingOverrides(drinkKey, serving));
    if (!added) {
      return false;
    }
    onRoundAdded?.({
      id: added.roundId,
      entryIds: added.entryIds,
      drinkKey,
      count: roundCount,
    });
    return true;
  };

  const addRound: LogDrink = (drinkKey, serving) => {
    const wasAdded = isJoined
      ? addRoundOfJoined(drinkKey, serving)
      : addRoundOfShared(drinkKey, serving);
    if (wasAdded) {
      return;
    }
    if (!hasRoomForDrink(session, drinkKey, 1)) {
      onRoundRefused?.();
    } else if (isJoined) {
      // The others were left, or the session was ended on another device, a
      // moment ago. The user had the drink all the same.
      addDrink(drinkKey, serving);
    }
  };

  return {
    roundCount,
    canLogRounds: roundCount >= MIN_ROUND_PEOPLE,
    addDrink,
    addRound,
  };
}

export default useDrinkLogging;
export type {DrinkLoggingCallbacks, DrinkLoggingParams};
