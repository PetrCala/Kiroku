import {AppState} from 'react-native';
import type {AppStateStatus} from 'react-native';
import * as ForegroundSync from '@libs/ForegroundSync';

/** The test double's own way to move the app between states. */
function moveAppTo(...states: AppStateStatus[]): void {
  const {emitCurrentTestState} = AppState as typeof AppState & {
    emitCurrentTestState: (state: AppStateStatus) => void;
  };
  states.forEach(state => emitCurrentTestState(state));
}

/** The app is put away and comes back, as an iPhone reports it. */
function leaveAppAndComeBack(): void {
  moveAppTo('inactive', 'background', 'active');
  ForegroundSync.markCameToFront();
}

/**
 * Control Center comes down over the app and goes again. The app stays where it
 * is, and `ForegroundSync` counts it as coming to the front all the same.
 */
function visitControlCenter(): void {
  moveAppTo('inactive', 'active');
  ForegroundSync.markCameToFront();
}

export {leaveAppAndComeBack, moveAppTo, visitControlCenter};
