/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * What the app says about the days of a made-up history, held to what it said
 * before a day could start at another hour. `recordDays.ts` says how to run this
 * file on the code from before, so it may not import anything newer.
 */
import fs from 'fs';
import path from 'path';
import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import {HISTORY, LIVE_SESSION, NOW, PREFERENCES} from '../fixtures/dayHistory';
import recordDays, {ME} from '../utils/recordDays';
import type {DayRecording} from '../utils/recordDays';

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
jest.mock('@context/global/FirebaseContext', () => {
  const auth = {currentUser: {uid: 'me'}};
  return {__esModule: true, useFirebase: () => ({auth})};
});
jest.mock('@components/OnyxProvider', () => {
  const users = {me: {timezone: {selected: 'Europe/Prague'}}};
  return {__esModule: true, useUserData: () => users};
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual<Record<string, unknown>>('@react-navigation/native'),
  useIsFocused: () => true,
}));
jest.mock('@userActions/SessionFeed', () => ({
  __esModule: true,
  fetchSessionsPage: jest.fn(),
}));

const FILE = path.join(__dirname, '../fixtures/dayRecording.json');

beforeAll(async () => {
  Onyx.init({keys: ONYXKEYS});
  await Onyx.multiSet({
    [ONYXKEYS.USER_DATA_LIST]: {
      [ME]: {timezone: {automatic: false, selected: 'Europe/Prague'}},
    },
    [ONYXKEYS.PREFERENCES]: PREFERENCES,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: HISTORY},
    [ONYXKEYS.ONGOING_SESSION_DATA]: LIVE_SESSION,
  });
  jest.useFakeTimers({
    now: NOW,
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
});

afterAll(() => {
  jest.useRealTimers();
});

it('says what it said before days could start at another hour', async () => {
  const recorded = await recordDays(PREFERENCES, 0);
  if (process.env.RECORD_DAYS === '1') {
    fs.writeFileSync(FILE, `${JSON.stringify(recorded, null, 1)}\n`);
  }
  const before = JSON.parse(fs.readFileSync(FILE, 'utf8')) as DayRecording;
  // On its own, since nothing below it means anything for another history.
  expect(recorded.history).toEqual(before.history);
  expect(recorded).toEqual(before);
});
