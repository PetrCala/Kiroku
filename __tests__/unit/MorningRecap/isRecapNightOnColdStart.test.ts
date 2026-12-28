/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys, and the server's names */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/** Whether a cold start leaves the live session to the morning recap. */
import Onyx from 'react-native-onyx';
import Log from '@libs/Log';
import isRecapNightOnColdStart from '@libs/Navigation/isRecapNightOnColdStart';
import ONYXKEYS from '@src/ONYXKEYS';
import type {RecapDraft} from '@src/types/onyx';
import {buildNight, SAMPLE_NIGHTS} from '../../utils/morningRecapNights';
import type {SampleNight} from '../../utils/morningRecapNights';

const ME = 'account-a';
const MORNING = SAMPLE_NIGHTS.fiveDrinks;

const mockAuth = {currentUser: {uid: 'account-a'} as {uid: string} | null};
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));
const mockFlags = {isOn: true};
jest.mock('@libs/MorningRecap/isMorningRecapEnabled', () => ({
  __esModule: true,
  default: () => mockFlags.isOn,
}));
const mockNow = jest.fn();
jest.mock('@libs/MorningRecap/getRecapNow', () => ({
  __esModule: true,
  default: () => mockNow() as unknown,
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn(), hmmm: jest.fn()},
}));

async function store({sessions, now}: SampleNight): Promise<void> {
  mockNow.mockReturnValue(now);
  await Onyx.multiSet({
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: sessions.stored},
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  mockAuth.currentUser = {uid: ME};
  mockFlags.isOn = true;
  await Onyx.clear();
  await store(MORNING);
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('says yes to a night the recap is for', async () => {
  expect(await isRecapNightOnColdStart(MORNING.night)).toBe(true);
});

it('says no to a session that is still going', async () => {
  const going = buildNight({
    drinks: ['20:00 beer', '22:00 beer'],
    now: '2026-12-25 22:30',
  });
  await store(going);
  expect(await isRecapNightOnColdStart(going.night)).toBe(false);
});

it('waits for the list of done nights', async () => {
  await Onyx.set(ONYXKEYS.MORNING_RECAP_DONE, {[MORNING.sessionId]: 1});
  expect(await isRecapNightOnColdStart(MORNING.night)).toBe(false);
});

it('waits for the draft', async () => {
  // Too old for the rule, so only the drinks in the draft make it a night.
  const old = buildNight({
    drinks: ['20:00 beer', '23:00 beer'],
    now: '2027-01-02 10:00',
  });
  await store(old);
  expect(await isRecapNightOnColdStart(old.night)).toBe(false);
  const draft: RecapDraft = {
    sessionId: old.sessionId,
    added: [{id: 'added', key: 'beer', question: {type: 'after', from: 0}}],
    takenBack: [],
    step: 1,
  };
  await Onyx.set(ONYXKEYS.MORNING_RECAP_DRAFT, draft);
  expect(await isRecapNightOnColdStart(old.night)).toBe(true);
});

it('leaves out a session whose delete can still be undone', async () => {
  await Onyx.set(ONYXKEYS.HELD_SESSION_DELETE, {
    userID: ME,
    sessionId: MORNING.sessionId,
    sessionName: '',
    runID: '',
  });
  expect(await isRecapNightOnColdStart(MORNING.night)).toBe(false);
});

it('reads nothing with the recap off, and without a session', async () => {
  const connect = jest.spyOn(Onyx, 'connectWithoutView');
  mockFlags.isOn = false;
  expect(await isRecapNightOnColdStart(MORNING.night)).toBe(false);
  mockFlags.isOn = true;
  expect(await isRecapNightOnColdStart(undefined)).toBe(false);
  mockAuth.currentUser = null;
  expect(await isRecapNightOnColdStart(MORNING.night)).toBe(false);
  expect(connect).not.toHaveBeenCalled();
});

it('says no when something goes wrong, so the app starts as ever', async () => {
  const warn = jest.spyOn(Log, 'warn').mockImplementation(() => {});
  mockNow.mockImplementation(() => {
    throw new Error('no clock');
  });
  expect(await isRecapNightOnColdStart(MORNING.night)).toBe(false);
  expect(warn).toHaveBeenCalledTimes(1);
});
