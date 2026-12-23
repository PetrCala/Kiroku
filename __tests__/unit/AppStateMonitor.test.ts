import {AppState} from 'react-native';
import type {AppStateStatus} from 'react-native';
import AppStateMonitor from '@libs/AppStateMonitor';

/** The test double's own way to move the app between states. */
function moveTo(...states: AppStateStatus[]) {
  const {emitCurrentTestState} = AppState as typeof AppState & {
    emitCurrentTestState: (state: AppStateStatus) => void;
  };
  states.forEach(state => emitCurrentTestState(state));
}

const stops: Array<() => void> = [];

function listen(): jest.Mock {
  const callback = jest.fn();
  stops.push(AppStateMonitor.addBecameActiveListener(callback));
  return callback;
}

beforeEach(() => moveTo('active'));

afterEach(() => stops.splice(0).forEach(stop => stop()));

describe('addBecameActiveListener', () => {
  // On iOS the watch bridge listens first and the catch-up on what the app
  // missed second, so the second one is the one that matters.
  it('tells every listener that the app came back, not only the first', () => {
    const first = listen();
    const second = listen();

    moveTo('background', 'active');
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);

    moveTo('inactive', 'background', 'inactive', 'active');
    expect(first).toHaveBeenCalledTimes(2);
    expect(second).toHaveBeenCalledTimes(2);
  });

  it('tells a listener added in the background about the first return', () => {
    moveTo('background');
    const callback = listen();

    moveTo('active');
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('says nothing when the app was active all along', () => {
    const callback = listen();

    moveTo('active');
    expect(callback).not.toHaveBeenCalled();
  });
});
