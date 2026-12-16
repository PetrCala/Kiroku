import {useEffect, useState} from 'react';
import type {Dispatch, SetStateAction} from 'react';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import CONST from '@src/CONST';

/**
 * The drink just removed, for as long as the offer to put it back is up: a few
 * seconds, after which it lapses on its own.
 *
 * The one clock lives here, with the drink, and not with what shows the offer.
 * The offer moves between the screen and the sheet of every drink, and it has
 * the same time left wherever it is shown.
 */
function useRemovedDrink(): [
  SessionEntryWithId | null,
  Dispatch<SetStateAction<SessionEntryWithId | null>>,
] {
  const [removedDrink, setRemovedDrink] = useState<SessionEntryWithId | null>(
    null,
  );
  const removedId = removedDrink?.id;

  useEffect(() => {
    if (!removedId) {
      return;
    }
    // Armed once per removed drink: a newer removal starts the window over.
    const timer = setTimeout(
      () => setRemovedDrink(null),
      CONST.SESSION.UNDO_WINDOW_MS,
    );
    return () => clearTimeout(timer);
  }, [removedId]);

  return [removedDrink, setRemovedDrink];
}

export default useRemovedDrink;
