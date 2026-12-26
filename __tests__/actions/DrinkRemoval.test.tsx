/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * Removing a round from a live shared session, and taking it back: the drinks
 * go from the screen at once, nothing is sent while the undo is still open, and
 * the removal goes out whatever ends the wait, the app being closed included.
 */
import {act, render, renderHook} from '@testing-library/react-native';
import React from 'react';
import {AppState} from 'react-native';
import type {AppStateStatus} from 'react-native';
import Onyx, {useOnyx} from 'react-native-onyx';
import HeldDrinkRemovalSync from '@components/HeldDrinkRemovalSync';
import useWithoutHeldDrinks from '@hooks/useWithoutHeldDrinks';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import getPlatform from '@libs/getPlatform';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import {removeOwnRoundDrink, removeRound} from '@userActions/JoinedRounds';
import {removeSharedEntries} from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DrinkingSession,
  HeldDrinkRemoval,
  SharedSession,
} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  removeSharedEntries: jest.fn(),
}));
jest.mock('@userActions/JoinedRounds', () => ({
  removeRound: jest.fn(),
  removeOwnRoundDrink: jest.fn(),
}));
let mockIsJoinedEnabled = true;
jest.mock('@libs/JoinedSessionUtils', () => ({
  isJoinedSessionsEnabled: () => mockIsJoinedEnabled,
}));
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsJoinedEnabled,
}));
let mockHasSharedSession: boolean;
let mockHasStoredSession: boolean;
jest.mock('@userActions/DrinkingSession', () => ({
  getStoredSession: () => (mockHasStoredSession ? {} : undefined),
  getSharedSessionCopies: jest.fn(() => ({
    shared: mockHasSharedSession ? {} : undefined,
  })),
}));
jest.mock('@libs/SharedSessionUtils', () => ({
  isSharedSessionsEnabled: () => true,
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
const mockAuth: {currentUser: {uid: string} | null} = {currentUser: null};
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: jest.fn(() => 'ios'),
}));

const ME = 'uid-me';
const JANA = 'uid-jana';
const SESSION = '-Nsession';
const ROUND = '-Nround';
const START = 1_700_000_000_000;

const drink = (target: string, count = 1) => ({
  ts: START,
  key: 'beer' as const,
  count,
  source: CONST.SESSION.ENTRY_SOURCE.PHONE,
  author_uid: ME,
  target_uid: target,
  created_at: START,
  round_id: ROUND,
});
const entries = {mine: drink(ME, 2), janas: drink(JANA)};
const session = {
  id: SESSION,
  ongoing: true,
  schema_version: CONST.SESSION.SCHEMA_VERSION,
  start_time: START,
  entries: {mine: entries.mine, alone: {...drink(ME), round_id: undefined}},
} as unknown as DrinkingSession;
const sharedSession = {
  schema_version: CONST.SESSION.SCHEMA_VERSION,
  entries,
} as unknown as SharedSession;

const leftover: HeldDrinkRemoval = {
  id: ROUND,
  userID: ME,
  sessionId: SESSION,
  entryIds: ['mine', 'janas'],
  runID: 'an-earlier-run',
};

async function settle(): Promise<void> {
  await act(async () => {
    await new Promise<void>(resolve => {
      setTimeout(resolve, 0);
    });
  });
}

/** The drinks the session screen shows: the user's own, and everyone's. */
function shownDrinks() {
  const {result} = renderHook(() =>
    useWithoutHeldDrinks(SESSION, {session, sharedSession}),
  );
  const ids = (copy: {entries?: SessionEntries} | undefined) =>
    Object.entries(copy?.entries ?? {})
      .filter(([, entry]) => !entry.deleted)
      .map(([id]) => id)
      .sort();
  return () => ({
    own: ids(result.current.session),
    everyones: ids(result.current.sharedSession),
  });
}

let goTo: (state: AppStateStatus) => void;

describe('DrinkRemoval', () => {
  beforeAll(() => {
    Onyx.init({keys: ONYXKEYS});
  });

  beforeEach(async () => {
    mockAuth.currentUser = {uid: ME};
    jest.mocked(getPlatform).mockReturnValue(CONST.PLATFORM.IOS);
    mockHasSharedSession = true;
    mockHasStoredSession = true;
    mockIsJoinedEnabled = true;
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation(
        (_type: string, listener: (state: AppStateStatus) => void) => {
          goTo = listener;
          return {remove: jest.fn()};
        },
      );
    DrinkRemoval.forgetHeldDrinkRemoval();
    await Onyx.clear();
    jest.clearAllMocks();
  });

  it('hides the drinks at once and sends nothing, and an undo brings back the very same ones', async () => {
    const shown = shownDrinks();
    await settle();
    expect(shown()).toEqual({
      own: ['alone', 'mine'],
      everyones: ['janas', 'mine'],
    });

    DrinkRemoval.holdDrinkRemoval(SESSION, ROUND, ['mine', 'janas']);
    await settle();
    expect(shown()).toEqual({own: ['alone'], everyones: []});

    DrinkRemoval.undoDrinkRemoval(ROUND);
    await settle();
    expect(shown()).toEqual({
      own: ['alone', 'mine'],
      everyones: ['janas', 'mine'],
    });
    DrinkRemoval.sendHeldDrinkRemoval(ROUND);
    expect(removeSharedEntries).not.toHaveBeenCalled();
  });

  it('sends the removal once, and only the one it is asked for', async () => {
    DrinkRemoval.holdDrinkRemoval(SESSION, ROUND, ['mine', 'janas']);
    DrinkRemoval.sendHeldDrinkRemoval('another-round');
    expect(removeSharedEntries).not.toHaveBeenCalled();

    DrinkRemoval.sendHeldDrinkRemoval(ROUND);
    DrinkRemoval.sendHeldDrinkRemoval(ROUND);
    expect(removeSharedEntries).toHaveBeenCalledTimes(1);
    expect(removeSharedEntries).toHaveBeenCalledWith(SESSION, [
      'mine',
      'janas',
    ]);
  });

  it('sends the one it holds when another is removed', () => {
    DrinkRemoval.holdDrinkRemoval(SESSION, ROUND, ['mine', 'janas']);
    DrinkRemoval.holdDrinkRemoval(SESSION, 'mine-2', ['mine-2']);
    expect(removeSharedEntries).toHaveBeenCalledTimes(1);
    expect(removeSharedEntries).toHaveBeenCalledWith(SESSION, [
      'mine',
      'janas',
    ]);
  });

  it('never sends a removal under another account', () => {
    DrinkRemoval.holdDrinkRemoval(SESSION, ROUND, ['mine', 'janas']);
    mockAuth.currentUser = {uid: JANA};
    DrinkRemoval.sendHeldDrinkRemoval();
    expect(removeSharedEntries).not.toHaveBeenCalled();
  });

  it.each([
    [CONST.PLATFORM.IOS, 1],
    [CONST.PLATFORM.WEB, 0],
  ])(
    'when the app goes to the background on %s, sends %i',
    async (platform, times) => {
      jest.mocked(getPlatform).mockReturnValue(platform);
      render(<HeldDrinkRemovalSync />);
      await settle();
      DrinkRemoval.holdDrinkRemoval(SESSION, ROUND, ['mine', 'janas']);
      goTo('background');
      expect(removeSharedEntries).toHaveBeenCalledTimes(times);
    },
  );

  it('sends what a closed app left behind, once the session is there', async () => {
    await Onyx.set(ONYXKEYS.HELD_DRINK_REMOVAL, leftover);
    mockHasSharedSession = false;
    render(<HeldDrinkRemovalSync />);
    await settle();
    expect(removeSharedEntries).not.toHaveBeenCalled();
    // Until it is sent, the drinks stay off the screen.
    const shown = shownDrinks();
    await settle();
    expect(shown().everyones).toEqual([]);

    mockHasSharedSession = true;
    await act(async () => {
      await Onyx.merge(
        `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION}`,
        sharedSession,
      );
    });
    await settle();
    expect(removeSharedEntries).toHaveBeenCalledTimes(1);
    expect(removeSharedEntries).toHaveBeenCalledWith(SESSION, [
      'mine',
      'janas',
    ]);
  });

  describe('in a joined session', () => {
    it('hides the drink at once, and takes back what was asked for', async () => {
      const shown = shownDrinks();
      await settle();

      DrinkRemoval.holdJoinedDrinkRemoval(SESSION, 'mine', 'own');
      await settle();
      expect(shown().own).toEqual(['alone']);
      DrinkRemoval.undoDrinkRemoval('mine');
      await settle();
      expect(shown().own).toEqual(['alone', 'mine']);
      expect(removeOwnRoundDrink).not.toHaveBeenCalled();

      DrinkRemoval.holdJoinedDrinkRemoval(SESSION, 'mine', 'own');
      DrinkRemoval.sendHeldDrinkRemoval('mine');
      expect(removeOwnRoundDrink).toHaveBeenCalledTimes(1);
      expect(removeOwnRoundDrink).toHaveBeenCalledWith(SESSION, 'mine');
      expect(removeRound).not.toHaveBeenCalled();

      DrinkRemoval.holdJoinedDrinkRemoval(SESSION, 'mine', 'round');
      DrinkRemoval.sendHeldDrinkRemoval('mine');
      expect(removeRound).toHaveBeenCalledTimes(1);
      expect(removeRound).toHaveBeenCalledWith(SESSION, 'mine');
      expect(removeSharedEntries).not.toHaveBeenCalled();
    });

    it('sends what a closed app left behind, once the session is there', async () => {
      await Onyx.set(ONYXKEYS.HELD_DRINK_REMOVAL, {
        ...leftover,
        id: 'mine',
        entryIds: ['mine'],
        joinedRemoval: 'round',
      });
      mockHasStoredSession = false;
      render(<HeldDrinkRemovalSync />);
      await settle();
      expect(removeRound).not.toHaveBeenCalled();

      mockHasStoredSession = true;
      await act(async () => {
        await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
          [ME]: {[SESSION]: session},
        });
      });
      await settle();
      expect(removeRound).toHaveBeenCalledTimes(1);
      expect(removeSharedEntries).not.toHaveBeenCalled();
    });

    it('keeps it for later with joined sessions switched off', async () => {
      mockIsJoinedEnabled = false;
      await Onyx.set(ONYXKEYS.HELD_DRINK_REMOVAL, {
        ...leftover,
        joinedRemoval: 'own',
      });
      render(<HeldDrinkRemovalSync />);
      await settle();
      expect(removeOwnRoundDrink).not.toHaveBeenCalled();
      expect(removeSharedEntries).not.toHaveBeenCalled();
    });

    it("doesn't make the next shared one a joined one", async () => {
      DrinkRemoval.holdJoinedDrinkRemoval(SESSION, 'mine', 'own');
      DrinkRemoval.holdDrinkRemoval(SESSION, ROUND, ['mine', 'janas']);
      await settle();
      const {result} = renderHook(() => useOnyx(ONYXKEYS.HELD_DRINK_REMOVAL));
      await settle();
      expect(result.current[0]).toMatchObject({id: ROUND});
      expect(result.current[0]?.joinedRemoval).toBeUndefined();
    });
  });

  describe('putting back a drink removed from a past session being edited', () => {
    const removed: SessionEntryWithId = {id: 'mine', ...entries.mine};
    const edited = {
      ...session,
      ongoing: false,
      entries: {mine: {...entries.mine, deleted: true, edited_at: START + 1}},
    } as unknown as DrinkingSession;

    it('returns the same drink, still in its round', async () => {
      await Onyx.set(ONYXKEYS.EDIT_SESSION_DATA, edited);
      DSUtils.setLocalSessionCache(ONYXKEYS.EDIT_SESSION_DATA, edited);

      expect(DrinkRemoval.restoreEditedDrink(SESSION, removed)).toBe(true);
      await settle();
      expect(DSUtils.getDrinkingSessionData(SESSION)?.entries).toEqual({
        mine: entries.mine,
      });
    });

    it('leaves a session that is not being edited alone', () => {
      DSUtils.setLocalSessionCache(ONYXKEYS.EDIT_SESSION_DATA, undefined);
      expect(DrinkRemoval.restoreEditedDrink(SESSION, removed)).toBe(false);
    });
  });
});
