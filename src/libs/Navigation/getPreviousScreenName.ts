import type {State} from './types';

/**
 * Walks a navigation state down to its innermost active stack and returns the
 * name of the route directly below the focused screen — the screen the user
 * came from within that stack.
 *
 * The descent follows the last route at each level. The path from the root to a
 * screen in a modal is all stacks, where the last route is the focused one.
 *
 * @returns The previous screen's route name, or undefined if the focused screen
 * is the first one in its stack.
 */
function getPreviousScreenName(state: State): string | undefined {
  const focusedRoute = state.routes[state.routes.length - 1];
  if (focusedRoute?.state) {
    return getPreviousScreenName(focusedRoute.state);
  }
  return state.routes[state.routes.length - 2]?.name;
}

export default getPreviousScreenName;
