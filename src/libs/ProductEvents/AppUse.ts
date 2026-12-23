/** Counts the app being opened and its tabs being looked at. */
import type {NavigationState} from '@react-navigation/native';
import type {AppStateStatus} from 'react-native';
import {AppState} from 'react-native';
import * as FeatureFlags from '@libs/FeatureFlags';
import type {SignedInAccount} from '@libs/FeatureFlags';
import getTopmostBottomTabRoute from '@libs/Navigation/getTopmostBottomTabRoute';
import type {
  BottomTabName,
  RootStackParamList,
  State,
} from '@libs/Navigation/types';
import CONST from '@src/CONST';
import NAVIGATORS from '@src/NAVIGATORS';
import SCREENS from '@src/SCREENS';
import * as EventBuffer from './EventBuffer';
import type {Tab} from './events';
import quietly from './quietly';

/** Coming back sooner than this is still the same visit. */
const RESUME_AFTER_MS = 30 * 60 * 1000;

const TABS: Record<BottomTabName, Tab> = {
  [SCREENS.HOME]: 'home',
  [SCREENS.SOCIAL.ROOT]: 'friends',
  [SCREENS.STATISTICS.ROOT]: 'statistics',
  [SCREENS.SETTINGS.ROOT]: 'settings',
};

let hasColdStarted = false;
let backgroundedAt: number | undefined;

/** The tab on screen last, and whose it was: the next account starts afresh. */
let lastTab: {tab: Tab; accountID: SignedInAccount} | undefined;

function handleAppStateChange(state: AppStateStatus) {
  if (state === CONST.APP_STATE.BACKGROUND) {
    backgroundedAt ??= Date.now();
    return;
  }
  if (state !== CONST.APP_STATE.ACTIVE) {
    return;
  }
  const awayFor =
    backgroundedAt === undefined ? 0 : Date.now() - backgroundedAt;
  backgroundedAt = undefined;
  // Android can start the app in the background, for a push. It's opened only
  // once it comes to the front.
  if (!hasColdStarted) {
    hasColdStarted = true;
    EventBuffer.log('app_opened', {start: 'cold'});
  } else if (awayFor >= RESUME_AFTER_MS) {
    EventBuffer.log('app_opened', {start: 'resume'});
  }
}

/**
 * Look at which tab the navigation shows now. A tab under a modal isn't looked
 * at, so it counts when the modal is gone, and only if it isn't the one that was
 * there before.
 */
function handleNavigation(state: NavigationState | undefined) {
  quietly(() => {
    const topRoute = state?.routes[state.index];
    if (topRoute?.name !== NAVIGATORS.BOTTOM_TAB_NAVIGATOR) {
      return;
    }
    const route = getTopmostBottomTabRoute(state as State<RootStackParamList>);
    const tab = route && TABS[route.name];
    const accountID = FeatureFlags.getAccountID();
    if (!tab || (lastTab?.tab === tab && lastTab.accountID === accountID)) {
      return;
    }
    lastTab = {tab, accountID};
    EventBuffer.log('tab_viewed', {tab});
  });
}

function init() {
  quietly(() => {
    AppState.addEventListener('change', state =>
      quietly(() => handleAppStateChange(state)),
    );
    handleAppStateChange(AppState.currentState);
  });
}

export {handleNavigation, init};
