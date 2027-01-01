import useIsOnScreen from '@hooks/useIsOnScreen';
import usePouredDrinkNote from '@hooks/usePouredDrinkNote';
import type {PouredDrink} from '@libs/JoinedSessionDrinks';
import type {DrinkingSession} from '@src/types/onyx';

/**
 * What `PouredDrinkNote` tells of right now. The screen asks, and not the note
 * itself, because something else there has to make room for it.
 *
 * @param canShow Whether the note's place is free and nothing covers it
 */
function useShownPouredDrinks(
  session: DrinkingSession,
  canShow: boolean,
): {drinks: PouredDrink[]; markSeen: () => void} {
  const isOnScreen = useIsOnScreen();
  const {newDrinks, markSeen} = usePouredDrinkNote(session);
  return {drinks: canShow && isOnScreen ? newDrinks : [], markSeen};
}

export default useShownPouredDrinks;
