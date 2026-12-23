import type {NavigationState, PartialState} from '@react-navigation/native';
import {getStateFromPath} from '@react-navigation/native';
import type {RootStackParamList} from '@libs/Navigation/types';
import NAVIGATORS from '@src/NAVIGATORS';
import SCREENS from '@src/SCREENS';
import replacePathInNestedState from './replacePathInNestedState';

/**
 * The navigation state a link opens. The right modal opens over Home; every
 * other link gets the state React Navigation reads from the config.
 */
const getAdaptedStateFromPath: typeof getStateFromPath = (path, options) => {
  const normalizedPath = !path.startsWith('/') ? `/${path}` : path;

  const state = getStateFromPath(normalizedPath, options) as
    PartialState<NavigationState<RootStackParamList>> | undefined;
  if (state === undefined) {
    throw new Error('Unable to parse path');
  }
  replacePathInNestedState(state, path);

  const modalRoute = state.routes.find(
    route => route.name === NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
  );
  if (!modalRoute) {
    return state;
  }

  // `getPathFromState` needs the indexes to find the focused screen.
  return {
    index: 1,
    routes: [
      {
        name: NAVIGATORS.BOTTOM_TAB_NAVIGATOR,
        state: {index: 0, routes: [{name: SCREENS.HOME}]},
      },
      modalRoute,
    ],
  };
};

export default getAdaptedStateFromPath;
