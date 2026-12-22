/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The session screen's one offer to undo: that each kind is taken back by the
 * right operation, once, and that an offer nobody takes lapses on its own.
 */
import {act, renderHook} from '@testing-library/react-native';
import useSessionUndo from '@components/DrinkingSessionWindow/useSessionUndo';
import type {UndoOffer} from '@components/DrinkingSessionWindow/useSessionUndo';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {getSessionListItems} from '@libs/SessionRounds';
import type {SessionRound} from '@libs/SessionRounds';
import * as DS from '@userActions/DrinkingSession';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';

const SESSION_ID = 'session-1';
const UID = 'uid-me';
const JANA = 'uid-jana';
const START = Date.UTC(2023, 10, 14, 20, 0, 0);
const UNITS = {beer: 1};

jest.mock('@userActions/DrinkingSession', () => ({
  addSessionEntry: jest.fn(() => ({entryId: 'restored'})),
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  addRound: jest.fn(() => ({roundId: 'round-2', entryIds: ['again-1']})),
  claimEntries: jest.fn(),
  removeSharedEntries: jest.fn(),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({drinks_to_units: UNITS}),
}));

function drink(
  id: string,
  overrides: Partial<SessionEntryWithId> = {},
): SessionEntryWithId {
  return {
    id,
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: UID,
    target_uid: UID,
    created_at: START,
    ...overrides,
  };
}

function roundOfThree(): SessionRound {
  const shared = {round_id: 'round-1', volume_ml: 300, abv: 0.05};
  const [item] = getSessionListItems([
    drink('mine', shared),
    drink('janas', {...shared, target_uid: JANA}),
    drink('nobodys', {
      ...shared,
      target_uid: CONST.SHARED_SESSION.UNCLAIMED_TARGET,
    }),
  ]);
  if (item.kind !== 'round') {
    throw new Error('Expected a round');
  }
  return item.round;
}

function setUp() {
  const onRestored = jest.fn();
  const {result} = renderHook(() => useSessionUndo(SESSION_ID, onRestored));
  const offer = (next: UndoOffer) => act(() => result.current.setOffer(next));
  const undo = (taken: UndoOffer) => act(() => result.current.undo(taken));
  return {result, onRestored, offer, undo};
}

describe('useSessionUndo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('takes back a whole round just logged, for everyone', () => {
    const {result, offer, undo} = setUp();
    const added: UndoOffer = {
      kind: 'roundAdded',
      id: 'round-1',
      entryIds: ['mine', 'janas', 'nobodys'],
      drinkKey: 'beer',
      count: 3,
    };
    offer(added);
    undo(added);

    expect(SharedSessionOps.removeSharedEntries).toHaveBeenCalledTimes(1);
    expect(SharedSessionOps.removeSharedEntries).toHaveBeenCalledWith(
      SESSION_ID,
      ['mine', 'janas', 'nobodys'],
    );
    expect(result.current.offer).toBeNull();
  });

  it('logs a removed round again for the people who had it', () => {
    const {onRestored, offer, undo} = setUp();
    const removed: UndoOffer = {
      kind: 'roundRemoved',
      id: 'round-1',
      round: roundOfThree(),
    };
    offer(removed);
    undo(removed);

    expect(SharedSessionOps.addRound).toHaveBeenCalledTimes(1);
    expect(SharedSessionOps.addRound).toHaveBeenCalledWith(SESSION_ID, {
      drinkKey: 'beer',
      ts: START,
      volume_ml: 300,
      abv: 0.05,
      targets: [UID, JANA],
      unclaimedCount: 1,
    });
    expect(onRestored).toHaveBeenCalledWith('again-1');
  });

  it.each(['drinkDeclined', 'drinkGiven'] as const)(
    'claims the same drink back after %s, and logs nothing new',
    kind => {
      const {onRestored, offer, undo} = setUp();
      const handedOn: UndoOffer = {kind, id: 'mine', entry: drink('mine')};
      offer(handedOn);
      undo(handedOn);

      expect(SharedSessionOps.claimEntries).toHaveBeenCalledWith(SESSION_ID, [
        'mine',
      ]);
      expect(DS.addSessionEntry).not.toHaveBeenCalled();
      expect(onRestored).toHaveBeenCalledWith('mine');
    },
  );

  it('logs a removed drink again as it was', () => {
    const {onRestored, offer, undo} = setUp();
    const removed: UndoOffer = {
      kind: 'drinkRemoved',
      id: 'mine',
      entry: drink('mine', {count: 2, volume_ml: 300, abv: 0.04}),
    };
    offer(removed);
    undo(removed);

    expect(DS.addSessionEntry).toHaveBeenCalledWith(SESSION_ID, {
      drinkKey: 'beer',
      amount: 2,
      drinksToUnits: UNITS,
      ts: START,
      volume_ml: 300,
      abv: 0.04,
    });
    expect(onRestored).toHaveBeenCalledWith('restored');
  });

  it('lapses after a few seconds, and a newer offer starts the time over', () => {
    const {result, offer} = setUp();
    const round = (id: string): UndoOffer => ({
      kind: 'roundAdded',
      id,
      entryIds: [`${id}-mine`, `${id}-janas`],
      drinkKey: 'beer',
      count: 2,
    });
    offer(round('round-1'));
    act(() => {
      jest.advanceTimersByTime(CONST.SESSION.UNDO_WINDOW_MS - 1);
    });
    offer(round('round-2'));
    act(() => {
      jest.advanceTimersByTime(CONST.SESSION.UNDO_WINDOW_MS - 1);
    });
    expect(result.current.offer?.id).toBe('round-2');

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current.offer).toBeNull();
    expect(SharedSessionOps.removeSharedEntries).not.toHaveBeenCalled();
  });
});
