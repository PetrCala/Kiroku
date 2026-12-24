/**
 * @jest-environment node
 */

/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test references the mocked Onyx.merge to assert what the action issues; it is not app code */

/**
 * A language that nobody chose, such as the device's, must not replace one that
 * is stored on this device. Until the storage has been read nobody knows
 * whether there is one, so the action waits for it.
 */

import CONST from '@src/CONST';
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

// Heavy siblings App.ts imports that are irrelevant to the language.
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

const {EN, CS_CZ} = CONST.LOCALES;
const mockedMerge = jest.mocked(Onyx.merge);

// eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- reads the mock's calls, connects nothing
const mockedConnect = jest.mocked(Onyx.connect);

/** What App.ts connected when it was imported. */
const connections = mockedConnect.mock.calls.map(
  ([connection]) =>
    connection as {key: string; callback: (value: unknown) => void},
);

/** Onyx hands over what is stored for the language. */
function readStoredLocale(locale: string | undefined) {
  connections
    .filter(({key}) => key === ONYXKEYS.NVP_PREFERRED_LOCALE)
    .forEach(({callback}) => callback(locale));
}

beforeEach(() => {
  mockedMerge.mockClear();
});

// In this order: the storage is read once in a run of the app.
describe('a language by default', () => {
  it('waits for the stored language and gives way to it', async () => {
    const settled = App.setLocaleByDefault(CS_CZ);
    await new Promise(resolve => {
      setTimeout(resolve, 0);
    });
    expect(mockedMerge).not.toHaveBeenCalled();

    readStoredLocale(EN);
    await settled;
    expect(mockedMerge).not.toHaveBeenCalled();
  });

  it('is set when none is stored', async () => {
    readStoredLocale(undefined);
    await App.setLocaleByDefault(CS_CZ);
    expect(mockedMerge).toHaveBeenCalledTimes(1);
    expect(mockedMerge).toHaveBeenCalledWith(
      ONYXKEYS.NVP_PREFERRED_LOCALE,
      CS_CZ,
    );
  });
});
