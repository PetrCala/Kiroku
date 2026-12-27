/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test stores the user data directly, the way a cold start reads it from storage */

/**
 * Whose timezone counts: the session's, the account's or the device's. Runs
 * against real Onyx.
 */
import Onyx from 'react-native-onyx';
import DateUtils from '@libs/DateUtils';
import {getSessionDay, getSessionTimezone} from '@libs/DrinkingSessionUtils';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import type * as TimezoneUtilsModule from '@libs/TimezoneUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {SelectedTimezone, Timezone} from '@src/types/onyx/UserData';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: jest.fn(),
}));

jest.mock('@libs/TimezoneUtils', () => ({
  ...jest.requireActual<typeof TimezoneUtilsModule>('@libs/TimezoneUtils'),
  getDeviceTimezone: jest.fn(),
}));

const mockedGetAuth = getFirebaseAuth as unknown as jest.Mock;
const mockedGetDeviceTimezone = jest.mocked(getDeviceTimezone);

/** 23:30 in Prague, already the 25th in Tokyo and the afternoon in New York. */
const CHRISTMAS_EVE = Date.UTC(2026, 11, 24, 22, 30);

function signIn(uid: string | null) {
  mockedGetAuth.mockReturnValue({currentUser: uid ? {uid} : null});
}

async function store(timezones: Record<string, Timezone | undefined>) {
  const users = Object.fromEntries(
    Object.entries(timezones).map(([uid, timezone]) => [uid, {timezone}]),
  );
  await Onyx.set(ONYXKEYS.USER_DATA_LIST, users);
  await new Promise<void>(resolve => {
    setTimeout(resolve, 0);
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await Onyx.clear();
  signIn('me');
  mockedGetDeviceTimezone.mockReturnValue('America/New_York');
});

describe('getAccountTimezone', () => {
  it("is the signed-in user's, not a friend's", async () => {
    await store({
      friend: {automatic: true, selected: 'Asia/Tokyo'},
      me: {automatic: true, selected: 'Europe/Prague'},
    });
    expect(DateUtils.getAccountTimezone()).toBe('Europe/Prague');
  });

  it('holds when the user data arrives before the sign-in is restored', async () => {
    signIn(null);
    await store({me: {automatic: false, selected: 'Europe/Prague'}});
    expect(DateUtils.getAccountTimezone()).toBe('America/New_York');

    signIn('me');
    expect(DateUtils.getAccountTimezone()).toBe('Europe/Prague');
  });

  it('follows a change of account', async () => {
    await store({
      me: {automatic: true, selected: 'Europe/Prague'},
      other: {automatic: true, selected: 'Asia/Tokyo'},
    });
    signIn('other');
    expect(DateUtils.getAccountTimezone()).toBe('Asia/Tokyo');
  });

  it("is the device's when the account has none", async () => {
    await store({me: undefined});
    expect(DateUtils.getAccountTimezone()).toBe('America/New_York');
  });

  it('is the current name of an old one', async () => {
    await store({
      me: {automatic: false, selected: 'Asia/Calcutta' as SelectedTimezone},
    });
    expect(DateUtils.getAccountTimezone()).toBe('Asia/Kolkata');
  });
});

describe('getCurrentTimezone', () => {
  it("is the device's while the account is automatic", async () => {
    await store({me: {automatic: true, selected: 'Europe/Prague'}});
    expect(DateUtils.getCurrentTimezone()).toBe('America/New_York');

    mockedGetDeviceTimezone.mockReturnValue('Asia/Tokyo');
    expect(DateUtils.getCurrentTimezone()).toBe('Asia/Tokyo');
  });

  it("is the account's when it was set by hand", async () => {
    await store({me: {automatic: false, selected: 'Europe/Prague'}});
    expect(DateUtils.getCurrentTimezone()).toBe('Europe/Prague');
  });

  it("is the device's when the account has none", async () => {
    await store({me: undefined});
    expect(DateUtils.getCurrentTimezone()).toBe('America/New_York');
  });
});

describe('getLocalizedTime and getLocalizedDay', () => {
  beforeEach(() => store({me: {automatic: false, selected: 'Europe/Prague'}}));

  it('read in the timezone given', () => {
    expect(DateUtils.getLocalizedTime(CHRISTMAS_EVE, 'Asia/Tokyo')).toBe(
      '07:30',
    );
    expect(DateUtils.getLocalizedDay(CHRISTMAS_EVE, 'Asia/Tokyo')).toBe(
      '12-25',
    );
  });

  it("read in the account's timezone without one", () => {
    expect(DateUtils.getLocalizedTime(CHRISTMAS_EVE)).toBe('23:30');
    expect(
      DateUtils.getLocalizedDay(CHRISTMAS_EVE, undefined, 'd MMMM yyyy'),
    ).toBe('24 December 2026');
  });

  it.each([undefined, null, NaN])('are "unknown" for %p', ts => {
    expect(DateUtils.getLocalizedTime(ts)).toBe('unknown');
    expect(DateUtils.getLocalizedDay(ts)).toBe('unknown');
  });
});

describe('getSessionTimezone and getSessionDay', () => {
  beforeEach(() => store({me: {automatic: true, selected: 'Europe/Prague'}}));

  it("are the session's own", () => {
    const session = {
      start_time: CHRISTMAS_EVE,
      timezone: 'Asia/Tokyo' as const,
    };
    expect(getSessionTimezone(session)).toBe('Asia/Tokyo');
    expect(getSessionDay(session, 0)).toBe('2026-12-25');
  });

  it("are the account's for a session without a timezone, not the device's", () => {
    const session = {
      start_time: Date.UTC(2026, 11, 24, 23, 30),
      timezone: undefined,
    };
    expect(getSessionTimezone(session)).toBe('Europe/Prague');
    expect(getSessionTimezone(undefined)).toBe('Europe/Prague');
    expect(getSessionDay(session, 0)).toBe('2026-12-25');
  });

  it('take a start that is stored as a string', () => {
    const session = {
      start_time: String(CHRISTMAS_EVE) as unknown as number,
      timezone: 'Asia/Tokyo' as const,
    };
    expect(getSessionDay(session, 0)).toBe('2026-12-25');
  });

  it("are the device's while there is no account data", async () => {
    await store({});
    const session = {
      start_time: Date.UTC(2026, 11, 25, 2, 0),
      timezone: undefined,
    };
    expect(getSessionTimezone(session)).toBe('America/New_York');
    expect(getSessionDay(session, 0)).toBe('2026-12-24');
  });
});
