/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what a launch reads from storage */

/**
 * A round logged offline and removed, with the app closed before the offer to
 * undo was gone. The next launch has to send the removal, and only once it has
 * the drink: the live session, the only place an unsent drink is in, and the
 * stored sessions come from storage in either order.
 */
import {act, render} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import type * as OnyxModule from 'react-native-onyx';
import HeldDrinkRemovalSync from '@components/HeldDrinkRemovalSync';
import * as LiveSessionCache from '@libs/LiveSessionCache';
import * as DS from '@userActions/DrinkingSession';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession, HeldDrinkRemoval} from '@src/types/onyx';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
let mockAreJoinedSessionsOn = true;
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) =>
    flag === 'JOINED_SESSIONS'
      ? mockAreJoinedSessionsOn
      : flag === 'SESSION_OPS' || flag === 'SESSIONS_V2_SCHEMA',
}));
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreJoinedSessionsOn,
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => false,
}));
// An empty test storage is read at once, and a real one isn't.
let mockIsStorageRead = true;
jest.mock('@hooks/useCachedDrinkingSessions', () => ({
  __esModule: true,
  default: () => {
    const [sessions, metadata] = jest
      .requireActual<typeof OnyxModule>('react-native-onyx')
      .useOnyx('cachedDrinkingSessions');
    return [
      sessions,
      mockIsStorageRead ? metadata : {...metadata, status: 'loading'},
    ];
  },
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => 'ios',
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  goBack: jest.fn(),
}));
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

const ME = 'me';
const SESSION = '-Nsession';
const START = 1_700_000_000_000;
const HOUR = 3_600_000;

const stored = {
  id: SESSION,
  schema_version: CONST.SESSION.SCHEMA_VERSION,
  start_time: START,
  ongoing: true,
  joined_id: '-Nlink',
  entries: {},
} as unknown as DrinkingSession;

const withRound = {
  ...stored,
  entries: {
    mine: {
      ts: START + 1000,
      key: 'beer',
      count: 1,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
      author_uid: ME,
      target_uid: ME,
      created_at: START + 1000,
      round_id: '-Nround',
      round_targets: {theirs: 'sam'},
    },
  },
} as unknown as DrinkingSession;

const leftover: HeldDrinkRemoval = {
  id: 'mine',
  userID: ME,
  sessionId: SESSION,
  entryIds: ['mine'],
  joinedRemoval: 'round',
  removedAt: START + 2000,
  runID: 'an-earlier-run',
};

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  });
}

const readStoredSessions = () =>
  act(async () => {
    await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
      [ME]: {[SESSION]: stored},
    });
  });
const readLiveSession = () =>
  act(async () => {
    await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, withRound);
  });

/** What is still being held, as the next launch would find it. */
function readHeld(): Promise<HeldDrinkRemoval | undefined> {
  return new Promise(resolve => {
    // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only Onyx read; useOnyx() requires a React render this helper doesn't have
    const connection = Onyx.connect({
      key: ONYXKEYS.HELD_DRINK_REMOVAL,
      reuseConnection: false,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value ?? undefined);
      },
    });
  });
}

let sent: jest.SpyInstance;

async function launch(removal = leftover) {
  await Onyx.set(ONYXKEYS.HELD_DRINK_REMOVAL, removal);
  render(<HeldDrinkRemovalSync />);
  await settle();
}

describe('a round removed right before the app closed', () => {
  beforeAll(() => {
    Onyx.init({keys: ONYXKEYS});
  });

  beforeEach(async () => {
    mockAreJoinedSessionsOn = true;
    mockIsStorageRead = true;
    sent = jest.spyOn(DS, 'sendSessionOps').mockImplementation(jest.fn());
    jest.spyOn(Date, 'now').mockReturnValue(START + HOUR);
    DrinkRemoval.forgetHeldDrinkRemoval();
    LiveSessionCache.set(undefined);
    await Onyx.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const expectSentOnce = () => {
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          type: CONST.SESSION_OP.TYPE.REMOVE_ROUND,
          payload: {entryId: 'mine'},
        }),
      ],
      SESSION,
      expect.any(Function),
    );
  };

  it('waits for the live session when the stored ones come first', async () => {
    await launch();
    await readStoredSessions();
    await settle();
    expect(sent).not.toHaveBeenCalled();
    expect(await readHeld()).toEqual(leftover);

    await readLiveSession();
    await settle();
    expectSentOnce();
    expect(await readHeld()).toBeUndefined();
  });

  it('goes out when the live session comes first', async () => {
    await launch();
    await readLiveSession();
    await settle();
    expectSentOnce();

    await readStoredSessions();
    await settle();
    expectSentOnce();
    expect(await readHeld()).toBeUndefined();
  });

  it('goes out when the server has put the drink in the stored session', async () => {
    await launch();
    await readStoredSessions();
    await act(async () => {
      await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [ME]: {[SESSION]: {entries: withRound.entries}},
      });
    });
    await settle();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(await readHeld()).toBeUndefined();
  });

  it('waits while another one is held, and leaves that one alone', async () => {
    await launch();
    act(() => DrinkRemoval.holdJoinedDrinkRemoval('-Nother', 'another', 'own'));
    await settle();
    await readLiveSession();
    await settle();
    expectSentOnce();
    expect(await readHeld()).toMatchObject({id: 'another'});
  });

  it('stays with joined sessions switched off', async () => {
    mockAreJoinedSessionsOn = false;
    await launch();
    await readLiveSession();
    await settle();
    expect(sent).not.toHaveBeenCalled();
    expect(await readHeld()).toEqual(leftover);
  });

  it('still goes out days later, when the launch is slow to read the drink', async () => {
    jest.mocked(Date.now).mockReturnValue(START + 60 * HOUR);
    mockIsStorageRead = false;
    await launch();
    await readStoredSessions();
    await settle();
    expect(await readHeld()).toEqual(leftover);

    mockIsStorageRead = true;
    await readLiveSession();
    await settle();
    expectSentOnce();
  });

  it('is given up on after a day without the drink', async () => {
    jest.mocked(Date.now).mockReturnValue(START + 25 * HOUR);
    await launch();
    await readStoredSessions();
    await settle();
    expect(sent).not.toHaveBeenCalled();
    expect(await readHeld()).toBeUndefined();
  });
});
