/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A minus in one-tap logging (docs/one-tap-logging.md) on a drink that came with
 * a round, or from somebody else. It takes the way out a swipe does: a removal
 * that waits for its undo.
 */
import {renderHook} from '@testing-library/react-native';
import useDrinkRemoval from '@components/DrinkingSessionWindow/useDrinkRemoval';
import type {DrinkRemovalParams} from '@components/DrinkingSessionWindow/useDrinkRemoval';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import * as DS from '@userActions/DrinkingSession';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const mockHeld = new Set<string>();
jest.mock('@userActions/DrinkRemoval', () => ({
  holdJoinedDrinkRemoval: jest.fn((_sessionId: string, entryId: string) =>
    mockHeld.add(entryId),
  ),
  holdDrinkRemoval: jest.fn(),
  isHeldDrink: (entryId: string) => mockHeld.has(entryId),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  removeSessionEntry: jest.fn(),
  editSessionEntry: jest.fn(),
}));
jest.mock('@userActions/SharedSessionOps', () => ({declineEntry: jest.fn()}));
jest.mock('@libs/DrinkingSessionUtils', () => ({
  getDrinkingSessionData: () => undefined,
}));

const SESSION_ID = '-Nsession1';
const START = Date.UTC(2023, 10, 14, 20, 0, 0);

function beer(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: 'uid-A',
    target_uid: 'uid-A',
    created_at: START,
    ...overrides,
  };
}

const onUndoOffer = jest.fn();

function renderRemoval(
  entries: Record<string, SessionEntry>,
  params: Partial<DrinkRemovalParams> = {},
) {
  const session = {
    id: SESSION_ID,
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    ongoing: true,
    entries,
  } as unknown as DrinkingSession;
  return renderHook(() =>
    useDrinkRemoval({session, userID: 'uid-A', onUndoOffer, ...params}),
  ).result.current;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockHeld.clear();
});

describe('taking the latest drink of a type away', () => {
  it('holds a drink somebody else logged, and then goes on to the next', () => {
    const {removeLatestDrink} = renderRemoval(
      {
        own: beer(),
        poured: beer({ts: START + 1000, poured_by: 'uid-B'}),
      },
      {roundProfiles: {} as DrinkRemovalParams['roundProfiles']},
    );

    removeLatestDrink('beer');
    expect(DrinkRemoval.holdJoinedDrinkRemoval).toHaveBeenCalledWith(
      SESSION_ID,
      'poured',
      'own',
    );
    expect(onUndoOffer).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'drinkRemoved',
        id: 'poured',
        isHeld: true,
      }),
    );

    // The held one is still in the session, but it's gone for the user.
    removeLatestDrink('beer');
    expect(DS.removeSessionEntry).toHaveBeenCalledWith(SESSION_ID, 'own');
  });

  it('hands on a drink of a shared session that somebody else logged', () => {
    const {removeLatestDrink} = renderRemoval(
      {theirs: beer({author_uid: 'uid-B'})},
      {
        sharedSession: {
          members: {'uid-A': {status: 'active'}},
        } as unknown as SharedSession,
      },
    );

    removeLatestDrink('beer');

    expect(SharedSessionOps.declineEntry).toHaveBeenCalledWith(
      SESSION_ID,
      'theirs',
    );
    expect(DS.removeSessionEntry).not.toHaveBeenCalled();
  });

  it('does nothing for a type there is none of', () => {
    renderRemoval({own: beer()}).removeLatestDrink('wine');

    expect(DS.removeSessionEntry).not.toHaveBeenCalled();
    expect(onUndoOffer).not.toHaveBeenCalled();
  });
});
