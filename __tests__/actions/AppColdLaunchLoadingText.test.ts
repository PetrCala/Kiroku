/**
 * @jest-environment node
 */

/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test references the mocked Onyx.merge to assert what the action issues; it is not app code */

/**
 * The full-screen loading text (`APP_LOADING_TEXT`) is persisted, and whatever
 * sets it clears it only when its own work ends. A run that stops first (the
 * app killed, or the web page reloaded, while "Ending your session..." shows)
 * leaves it stored, and the next launch would open behind an overlay nothing
 * clears. The cold-launch reset drops it with `merge(key, null)`, the one write
 * that clears a persisted value (OnyxColdLaunchReset.test.ts proves that on real
 * Onyx).
 */

import ONYXKEYS from '@src/ONYXKEYS';
import * as App from '@userActions/App';
import Onyx from 'react-native-onyx';

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(() => 1),
    connectWithoutView: jest.fn(),
    disconnect: jest.fn(),
    merge: jest.fn(() => Promise.resolve()),
    set: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: jest.fn(),
}));

// App.ts registers a module-level AppState listener at import; stub react-native.
jest.mock('react-native', () => ({
  AppState: {addEventListener: jest.fn(), currentState: 'active'},
}));

// Heavy siblings App.ts imports that are irrelevant to the cold-launch reset.
jest.mock('@libs/API', () => ({
  write: jest.fn(),
  read: jest.fn(),
  makeRequestWithSideEffects: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));
jest.mock('@libs/Navigation/currentUrl', () => ({
  __esModule: true,
  default: jest.fn(() => ''),
}));
jest.mock('@libs/setCalendarLocale', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const mockedMerge = jest.mocked(Onyx.merge);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('the cold-launch reset', () => {
  it('clears a loading text the last run left behind', () => {
    App.resetBootstrapStateForColdLaunch();

    expect(mockedMerge).toHaveBeenCalledWith(ONYXKEYS.APP_LOADING_TEXT, null);
  });

  it('forgets that the API asked for an update', () => {
    App.resetBootstrapStateForColdLaunch();

    expect(mockedMerge).toHaveBeenCalledWith(ONYXKEYS.UPDATE_REQUIRED, null);
  });
});
