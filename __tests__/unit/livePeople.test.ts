/**
 * How the others are laid out on the live screen (docs/joined-sessions.md, 8.3):
 * how many lines they get on which screen, who has one of their own, and by what
 * name.
 */
import {
  getLiveLineCount,
  getLivePeople,
  getShortNames,
  splitLivePeople,
} from '@components/DrinkingSessionWindow/livePeople';
import type {LivePerson} from '@components/DrinkingSessionWindow/livePeople';
import type {JoinedRow} from '@hooks/useJoinedRows';
import type {UserDataList} from '@src/types/onyx';

const row = (userID: string, beers?: number): JoinedRow => ({
  userID,
  name: userID,
  isLive: true,
  ...(beers !== undefined && {
    item: {
      ownerID: userID,
      sessionId: `${userID}s`,
      isOwn: false,
      session: {
        schema_version: 2,
        start_time: 1,
        ongoing: true,
        entries: {
          e1: {
            ts: 1,
            key: 'beer',
            count: beers,
            source: 'phone',
            author_uid: userID,
            target_uid: userID,
            created_at: 1,
          },
        },
      },
    },
  }),
});

describe('how many lines the others get', () => {
  it.each([
    ['a small phone', 568, 1],
    ['a phone 667 high', 667, 1],
    ['the same under its status bar', 647, 1],
    ['the first height with room for two', 710, 2],
    ['a phone 812 high in a browser', 812, 3],
    ['the same with its system bars', 734, 2],
    ['a tall phone with its system bars', 763, 3],
    ['a tablet', 1366, 3],
  ])('%s', (_name, height, count) => {
    expect(getLiveLineCount(height)).toBe(count);
  });

  it.each([
    // On a short screen one other person keeps their row, and more of them share
    // the line of faces.
    [1, 1, 1, 0],
    [1, 2, 0, 2],
    [1, 8, 0, 8],
    [2, 2, 2, 0],
    [2, 3, 1, 2],
    [3, 3, 3, 0],
    [3, 4, 2, 2],
    [3, 8, 2, 6],
  ])(
    'with %i lines, %i people make %i rows and %i faces',
    (lines, count, rowCount, faceCount) => {
      const people = Array.from({length: count}, (_, index) => ({
        row: row(`u${index}`),
      }));
      const {rows, rest} = splitLivePeople(people, lines);
      expect([rows.length, rest.length]).toEqual([rowCount, faceCount]);
      expect([...rows, ...rest]).toEqual(people);
    },
  );
});

it('goes by first names, with an initial where two people share one', () => {
  expect(
    getShortNames(['Jana Nová', 'Kuba', 'Jana Dvořáková', 'Jana', ' Petr  P ']),
  ).toEqual(['Jana N.', 'Kuba', 'Jana D.', 'Jana', 'Petr']);
  expect(getShortNames([''])).toEqual(['']);
});

describe('the numbers', () => {
  const units = (people: LivePerson[]) =>
    people.map(({numbers}) => numbers?.units);
  const userDataList = {
    kuba: {preferences: {drinks_to_units: {beer: 2}}},
    jana: {preferences: {}},
  } as unknown as UserDataList;

  it("are by each owner's own factors", () => {
    const people = getLivePeople([row('kuba', 3)], userDataList, undefined);
    expect(units(people)).toEqual([6]);
  });

  it('are never 0 for want of the factors, or for somebody not to be seen', () => {
    expect(
      units(
        getLivePeople(
          [row('jana', 3), row('petra', 3), row('kuba')],
          userDataList,
          undefined,
        ),
      ),
    ).toEqual([undefined, undefined, undefined]);
  });
});
