/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */
/* eslint-disable rulesdir/no-api-in-views -- the single-user status read has no action yet, so the test sends it itself */

/**
 * A friend's status read from the server replaces the saved one. The server
 * sends it as a merge, and `latest_session.entries` is keyed by entry id, so a
 * plain deep merge kept the drinks of every earlier latest session and the
 * Friends tab counted them in the one that is running.
 *
 * Runs on the real pipeline (action -> API -> middleware -> OnyxUpdates ->
 * Onyx) with only the HTTP layer stubbed.
 */
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {READ_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import * as Profile from '@userActions/Profile';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinksToUnits, UserDataList, UserStatus} from '@src/types/onyx';

const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
      mockXhr(command, data) as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
  },
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'uid-me'}}),
}));

jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

const FRIEND = 'uid-klara';
const OTHER_FRIEND = 'uid-kuba';
const NOW = 1_700_000_000_000;
const PROFILE = {display_name: 'Klara', photo_url: ''};
const DRINKS_TO_UNITS = {beer: 1, wine: 1} as DrinksToUnits;

function status(
  sessionID: string,
  session: Record<string, unknown>,
): UserStatus {
  return {
    last_online: NOW,
    latest_session_id: sessionID,
    latest_session: {
      id: sessionID,
      start_time: NOW,
      ongoing: true,
      schema_version: CONST.SESSION.SCHEMA_VERSION,
      ...session,
    },
  };
}

function entry(key: string, count: number) {
  return {
    key,
    count,
    ts: NOW,
    created_at: NOW,
    author_uid: FRIEND,
    target_uid: FRIEND,
    source: 'phone',
  };
}

const OLD_STATUS = status('-Nold', {
  note: 'Old note',
  name: 'Old name',
  entries: {'entry-old': entry('beer', 17)},
});

/** Answer every request the way kiroku-api does: a merge per user. */
function answerWith(users: Record<string, unknown>) {
  mockXhr.mockResolvedValue({
    jsonCode: 200,
    onyxData: [
      {
        onyxMethod: Onyx.METHOD.MERGE,
        key: ONYXKEYS.USER_DATA_LIST,
        value: users,
      },
    ],
  });
}

let saved: UserDataList | undefined;
/** Every status of `FRIEND` a subscriber was handed. */
let seenStatuses: Array<UserStatus | undefined> = [];

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  }
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only view of the Onyx state; no React render here
  Onyx.connect({
    key: ONYXKEYS.USER_DATA_LIST,
    callback: value => {
      saved = value;
      seenStatuses.push(value?.[FRIEND]?.user_status);
    },
  });
});

beforeEach(async () => {
  mockXhr.mockReset();
  await Onyx.clear();
  await Onyx.merge(ONYXKEYS.NETWORK, {isOffline: false});
  await Onyx.set(ONYXKEYS.USER_DATA_LIST, {
    [FRIEND]: {
      profile: PROFILE,
      preferences: {drinks_to_units: DRINKS_TO_UNITS},
      user_status: OLD_STATUS,
    },
    [OTHER_FRIEND]: {profile: PROFILE, user_status: OLD_STATUS},
  });
  await settle();
  seenStatuses = [];
});

function savedUnits(): number {
  return DSUtils.calculateTotalUnits(
    saved?.[FRIEND]?.user_status?.latest_session ?? undefined,
    DRINKS_TO_UNITS,
    true,
  );
}

describe("saving a friend's status", () => {
  it('drops the drinks of the earlier session when a new one has none (batch read)', async () => {
    expect(savedUnits()).toBe(17);
    const fresh = status('-Nnew', {});
    answerWith({[FRIEND]: {profile: PROFILE, user_status: fresh}});

    const {statuses} = await Profile.fetchUsersData([FRIEND]);
    await settle();

    expect(statuses[FRIEND]).toEqual(fresh);
    expect(saved?.[FRIEND]?.user_status).toEqual(fresh);
    expect(savedUnits()).toBe(0);
  });

  it('drops them on the single-user status read too', async () => {
    const fresh = status('-Nnew', {entries: {'entry-new': entry('wine', 2)}});
    answerWith({[FRIEND]: {user_status: fresh}});

    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    await API.makeRequestWithSideEffects(
      READ_COMMANDS.OPEN_FRIEND_STATUS,
      {userID: FRIEND},
      {},
      CONST.API_REQUEST_TYPE.READ,
    );
    await settle();

    expect(saved?.[FRIEND]?.user_status).toEqual(fresh);
    expect(savedUnits()).toBe(2);
  });

  it('drops a session the server no longer sends', async () => {
    answerWith({[FRIEND]: {user_status: {last_online: NOW + 1}}});

    await Profile.fetchUsersData([FRIEND]);
    await settle();

    expect(saved?.[FRIEND]?.user_status).toEqual({last_online: NOW + 1});
  });

  it('never shows the friend without a status on the way', async () => {
    answerWith({[FRIEND]: {user_status: status('-Nnew', {})}});

    await Profile.fetchUsersData([FRIEND]);
    await settle();

    expect(seenStatuses.length).toBeGreaterThan(0);
    expect(seenStatuses).not.toContain(undefined);
  });

  it('leaves everything else that is saved alone', async () => {
    answerWith({[FRIEND]: {user_status: status('-Nnew', {})}});

    await Profile.fetchUsersData([FRIEND]);
    await settle();

    expect(saved?.[FRIEND]?.profile).toEqual(PROFILE);
    expect(saved?.[FRIEND]?.preferences?.drinks_to_units).toEqual(
      DRINKS_TO_UNITS,
    );
    expect(saved?.[OTHER_FRIEND]?.user_status).toEqual(OLD_STATUS);
  });

  it('still removes a status the reader may no longer see', async () => {
    answerWith({[FRIEND]: {user_status: null}});

    await Profile.fetchUsersData([FRIEND]);
    await settle();

    expect(saved?.[FRIEND]?.user_status).toBeUndefined();
    expect(saved?.[FRIEND]?.profile).toEqual(PROFILE);
  });
});
