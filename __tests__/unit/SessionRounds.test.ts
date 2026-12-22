/**
 * How a shared session's drinks become rows: a round is one, whoever it was
 * for, and stays where and what it was when someone changes their own drink
 * in it.
 */
import {
  getOwnRoundEntries,
  getRoundTargetIDs,
  getSessionListItems,
  getStillAbsentCount,
  getUnclaimedCount,
} from '@libs/SessionRounds';
import type {SessionRound} from '@libs/SessionRounds';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import CONST from '@src/CONST';

const START = Date.UTC(2023, 10, 14, 20, 0, 0);
const MINUTE = 60_000;
const ROUND = 'round-1';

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
    author_uid: 'ana',
    target_uid: 'ana',
    created_at: START,
    ...overrides,
  };
}

const inRound = (
  id: string,
  target: string,
  overrides: Partial<SessionEntryWithId> = {},
) =>
  drink(id, {
    ts: START + MINUTE,
    target_uid: target,
    round_id: ROUND,
    ...overrides,
  });

function onlyRound(entries: SessionEntryWithId[]): SessionRound {
  const item = getSessionListItems(entries).find(
    candidate => candidate.kind === 'round',
  );
  if (item?.kind !== 'round') {
    throw new Error('No round among the rows');
  }
  return item.round;
}

describe('getSessionListItems', () => {
  it('makes one row of a round, in its place among the other drinks', () => {
    const items = getSessionListItems([
      drink('first'),
      inRound('a', 'ana'),
      inRound('b', 'ben'),
      inRound('c', CONST.SHARED_SESSION.UNCLAIMED_TARGET),
      drink('last', {ts: START + 2 * MINUTE}),
    ]);
    expect(items.map(item => [item.kind, item.id])).toEqual([
      ['drink', 'first'],
      ['round', ROUND],
      ['drink', 'last'],
    ]);
  });

  it('keeps the round where it was when one person moves their drink back', () => {
    const items = getSessionListItems([
      inRound('b', 'ben', {ts: START - 30 * MINUTE, edited_at: START + 1}),
      drink('between'),
      inRound('a', 'ana'),
      inRound('c', 'cara'),
    ]);
    expect(items.map(item => item.id)).toEqual(['between', ROUND]);
  });

  it('names the round after a drink nobody has changed', () => {
    const round = onlyRound([
      inRound('b', 'ben', {volume_ml: 300, abv: 0.04, edited_at: START + 1}),
      inRound('a', 'ana'),
    ]);
    expect(round.drink.id).toBe('a');
  });

  it('reads as a plain drink once only one of the round is left', () => {
    expect(getSessionListItems([inRound('a', 'ana')])).toEqual([
      expect.objectContaining({kind: 'drink', id: 'a'}),
    ]);
  });

  it('is a row per drink in a session without rounds', () => {
    const entries = [drink('a'), drink('b', {ts: START + MINUTE})];
    expect(getSessionListItems(entries).map(item => item.id)).toEqual([
      'a',
      'b',
    ]);
  });
});

describe('a round', () => {
  const round = () =>
    onlyRound([
      inRound('a', 'ana'),
      inRound('b', 'ben', {count: 2}),
      inRound('c', CONST.SHARED_SESSION.UNCLAIMED_TARGET),
    ]);

  it('counts its drinks, and those nobody has claimed', () => {
    expect(round().count).toBe(4);
    expect(getUnclaimedCount(round())).toBe(1);
  });

  it('lists the user first, and never the unclaimed drinks', () => {
    expect(getRoundTargetIDs(round(), 'ben')).toEqual(['ben', 'ana']);
    expect(getRoundTargetIDs(round())).toEqual(['ana', 'ben']);
  });

  it("finds the user's own drinks, all of them, or none", () => {
    expect(getOwnRoundEntries(round(), 'ben').map(({id}) => id)).toEqual(['b']);
    expect(getOwnRoundEntries(round(), 'cara')).toEqual([]);
    const withClaimed = onlyRound([
      inRound('a', 'ana'),
      inRound('b', 'ben'),
      inRound('c', 'ben'),
    ]);
    expect(getOwnRoundEntries(withClaimed, 'ben').map(({id}) => id)).toEqual([
      'b',
      'c',
    ]);
  });
});

describe('getStillAbsentCount', () => {
  it.each([
    // [set to, people then, people now, still absent]
    [2, 3, 3, 2],
    [2, 3, 4, 1],
    [2, 3, 6, 0],
    // Someone leaving doesn't make anyone late.
    [2, 3, 2, 2],
  ])('%i with %i people is, with %i, %i', (count, then, now, expected) => {
    expect(getStillAbsentCount(count, then, now)).toBe(expected);
  });
});
