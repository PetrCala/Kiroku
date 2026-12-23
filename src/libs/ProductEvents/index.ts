/**
 * Product events: a short, closed list of things that happen in the app and that
 * the server can't see for itself (docs/experiments.md §3). The list is in
 * `events.ts`. Off unless `PRODUCT_EVENTS` is on and the person switched it on.
 */
import type {NavigationState} from '@react-navigation/native';
import * as AppUse from './AppUse';
import * as EventBuffer from './EventBuffer';
import {log} from './EventBuffer';
import * as LoggingFlow from './LoggingFlow';

/** Start counting. Called once, from `src/setup`. */
function init() {
  EventBuffer.init();
  AppUse.init();
}

/** Tell the counters where the navigation is now. */
function handleNavigation(state: NavigationState | undefined) {
  AppUse.handleNavigation(state);
  LoggingFlow.handleNavigation(state);
}

export {handleNavigation, init, log};
