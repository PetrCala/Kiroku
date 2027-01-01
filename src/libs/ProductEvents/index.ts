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

/**
 * Whether how the app is used may be kept somewhere else than in the events: on
 * a session, for what it was opened from (docs/home-day-menu.md, 3.1). The same
 * yes as for the events, and only one that is known for sure. Events can wait in
 * memory for the answer, and what goes into a session can't be taken back.
 */
function mayRecordUsage(): boolean {
  return EventBuffer.isOn();
}

export {handleNavigation, init, log, mayRecordUsage};
