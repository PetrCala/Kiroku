import {act, renderHook} from '@testing-library/react-native';
import usePouredDrinkNote from '@hooks/usePouredDrinkNote';
import type {
  DrinkingSession,
  DrinkingSessionList,
  SessionEntry,
} from '@src/types/onyx';

const SESSION_ID = '-S1';

let mockIsEnabled = true;
jest.mock('@hooks/useJoinedSessionsEnabled', () => () => mockIsEnabled);

let mockStored: DrinkingSessionList | undefined = {};
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => () => mockStored);

function drink(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: 1000,
    key: 'beer',
    count: 1,
    source: 'phone',
    author_uid: 'me',
    target_uid: 'me',
    created_at: 1000,
    ...overrides,
  };
}

const poured = (createdAt: number, overrides: Partial<SessionEntry> = {}) =>
  drink({created_at: createdAt, poured_by: 'sam', ...overrides});

function session(
  entries: DrinkingSession['entries'],
  id = SESSION_ID,
): DrinkingSession {
  return {id, start_time: 1, entries};
}

const render = (initialProps: DrinkingSession | undefined) =>
  renderHook(
    (props: {session: DrinkingSession | undefined}) =>
      usePouredDrinkNote(props.session),
    {initialProps: {session: initialProps}},
  );

const ids = (view: ReturnType<typeof render>) =>
  view.result.current.newDrinks.map(({entryId}) => entryId);

beforeEach(() => {
  mockIsEnabled = true;
  mockStored = {};
});

describe('usePouredDrinkNote', () => {
  it('tells of what arrives after the screen opened, once', () => {
    const view = render(session({old: poured(1), mine: drink()}));
    expect(ids(view)).toEqual([]);

    const later = {old: poured(1), b: poured(3), a: poured(2), mine: drink()};
    view.rerender({session: session(later)});
    expect(ids(view)).toEqual(['a', 'b']);
    expect(view.result.current.newDrinks[0]).toEqual({
      entryId: 'a',
      entry: poured(2),
      pouredBy: 'sam',
    });

    act(() => view.result.current.markSeen());
    expect(ids(view)).toEqual([]);
    view.rerender({session: session({...later, c: poured(4)})});
    expect(ids(view)).toEqual(['c']);
  });

  it("says nothing of the user's own drinks, or one that is gone again", () => {
    const view = render(session({}));
    view.rerender({session: session({mine: drink(), a: poured(2)})});
    expect(ids(view)).toEqual(['a']);
    view.rerender({
      session: session({mine: drink(), a: poured(2, {deleted: true})}),
    });
    expect(ids(view)).toEqual([]);
  });

  it('knows a drink the stored copy had before the screen caught up', () => {
    mockStored = undefined;
    const view = render(session({}));
    mockStored = {[SESSION_ID]: session({a: poured(1)})};
    view.rerender({session: session({})});
    view.rerender({session: session({a: poured(1)})});
    expect(ids(view)).toEqual([]);
  });

  it('starts over with another session', () => {
    const view = render(undefined);
    view.rerender({session: session({a: poured(1)})});
    expect(ids(view)).toEqual([]);
    view.rerender({session: session({b: poured(1)}, '-S2')});
    expect(ids(view)).toEqual([]);
    view.rerender({session: session({b: poured(1), c: poured(2)}, '-S2')});
    expect(ids(view)).toEqual(['c']);
  });

  it('is quiet with the flag off', () => {
    mockIsEnabled = false;
    const view = render(session({}));
    view.rerender({session: session({a: poured(2)})});
    expect(ids(view)).toEqual([]);
  });
});
