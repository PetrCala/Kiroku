import {useState} from 'react';
import {getNewPouredDrinks, getPouredDrinks} from '@libs/JoinedSessionDrinks';
import type {PouredDrink} from '@libs/JoinedSessionDrinks';
import type {
  DrinkingSession,
  DrinkingSessionId,
  SessionEntryId,
} from '@src/types/onyx';
import useCurrentUserDrinkingSessions from './useCurrentUserDrinkingSessions';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';

type PouredDrinkNote = {
  /**
   * What others have logged for the user since the screen opened and they
   * haven't been told of yet, the earliest first. One that is taken back or
   * removed leaves the list by itself.
   */
  newDrinks: PouredDrink[];

  /** The user has been told of `newDrinks`. */
  markSeen: () => void;
};

const NO_DRINKS: PouredDrink[] = [];

/**
 * The drinks somebody else just logged for the user, for the live screen to
 * tell them so. What was in the session when the screen opened is no news, and
 * each drink is told of once.
 */
function usePouredDrinkNote(
  session: DrinkingSession | null | undefined,
): PouredDrinkNote {
  const isEnabled = useJoinedSessionsEnabled();
  const stored = useCurrentUserDrinkingSessions();
  const sessionId = session?.id;
  const [seen, setSeen] = useState<{
    sessionId: DrinkingSessionId;
    ids: ReadonlySet<SessionEntryId>;
  }>();

  // At launch the session on screen can be a moment behind the stored copy, and
  // what that one brings was there before the screen was.
  if (isEnabled && sessionId && stored && seen?.sessionId !== sessionId) {
    const present = [session, stored[sessionId]].flatMap(getPouredDrinks);
    setSeen({sessionId, ids: new Set(present.map(({entryId}) => entryId))});
  }

  const newDrinks =
    isEnabled && seen && seen.sessionId === sessionId
      ? getNewPouredDrinks(session, seen.ids)
      : NO_DRINKS;

  const markSeen = () => {
    if (!sessionId || newDrinks.length === 0) {
      return;
    }
    const told = newDrinks.map(({entryId}) => entryId);
    setSeen(previous => ({
      sessionId,
      ids: new Set([
        ...(previous?.sessionId === sessionId ? previous.ids : []),
        ...told,
      ]),
    }));
  };

  return {newDrinks, markSeen};
}

export default usePouredDrinkNote;
export type {PouredDrinkNote};
