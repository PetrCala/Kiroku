/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * Nobody's days move unless they chose an hour and the feature is on. Held to
 * the same recording as `dayRecording.test.ts`, which says how it was made.
 */
import fs from 'fs';
import path from 'path';
import isEqual from 'lodash/isEqual';
import Onyx from 'react-native-onyx';
import {getDayStartHour} from '@libs/DayBoundary';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';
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

const before = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '../fixtures/dayRecording.json'),
    'utf8',
  ),
) as DayRecording;

const withHour = (hour?: DayStartHour): Preferences => ({
  ...PREFERENCES,
  ...(hour !== undefined && {day_start_hour: hour}),
});

async function record(isOn: boolean, hour?: DayStartHour) {
  const preferences = withHour(hour);
  await Onyx.multiSet({
    [ONYXKEYS.CONFIG]: {feature_flags: {DAY_BOUNDARY: isOn}},
    [ONYXKEYS.USER_DATA_LIST]: {
      [ME]: {timezone: {automatic: false, selected: 'Europe/Prague'}},
    },
    [ONYXKEYS.PREFERENCES]: preferences,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: HISTORY},
    [ONYXKEYS.ONGOING_SESSION_DATA]: LIVE_SESSION,
  });
  jest.useFakeTimers({
    now: NOW,
    // What an async `act` waits on.
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  return recordDays(preferences, getDayStartHour(preferences));
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await Onyx.clear();
});

afterEach(() => {
  jest.useRealTimers();
});

it.each<{who: string; isOn: boolean; hour?: DayStartHour}>([
  {who: 'with the feature off, whatever is stored', isOn: false, hour: 6},
  {who: 'for somebody who has not chosen', isOn: true},
  {who: 'for somebody who chose midnight', isOn: true, hour: 0},
])('leaves every day as it was $who', async ({isOn, hour}) => {
  expect(await record(isOn, hour)).toEqual(before);
});

// Without this, the ones above would also pass if the hour reached nothing.
it('moves days for somebody who chose an hour', async () => {
  const recorded = await record(true, 6);
  const moved = (Object.keys(before) as Array<keyof DayRecording>).filter(
    key => !isEqual(recorded[key], before[key]),
  );
  expect(moved.sort()).toEqual([
    'alcoholFreeRate',
    'calendar',
    'home',
    'list',
    'months',
    'moved',
    'overview',
    'sessions',
  ]);
});
