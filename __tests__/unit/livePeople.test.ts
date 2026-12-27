/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What a row with somebody else's running number says: by what name they go, how
 * many kinds of their drinks leave room for it, and what their number is.
 */
import {
  getDrinkKindCount,
  getLivePeople,
  getShortNames,
} from '@components/DrinkingSessionWindow/livePeople';
import type {LivePerson} from '@components/DrinkingSessionWindow/livePeople';
import type {JoinedRow} from '@hooks/useJoinedRows';
import type {UserDataList} from '@src/types/onyx';

// The text sizes of a phone that is set to none in particular.
jest.mock('@styles/variables', () => {
  const {default: variables} = jest.requireActual<{
    default: Record<string, unknown>;
  }>('@styles/variables');
  return {
    __esModule: true,
    default: {...variables, fontSizeLabel: 13, fontSizeNormal: 15},
  };
});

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

it('goes by first names, with an initial where two people share one', () => {
  expect(
    getShortNames(['Jana Nová', 'Kuba', 'Jana Dvořáková', 'Jana', ' Petr  P ']),
  ).toEqual(['Jana N.', 'Kuba', 'Jana D.', 'Jana', 'Petr']);
  expect(getShortNames([''])).toEqual(['']);
});

it('says as much of the surname as tells two people apart', () => {
  expect(
    getShortNames(['Jana Nováková', 'Jana Novotná', 'Jana Dvořáková']),
  ).toEqual(['Jana Nová.', 'Jana Novo.', 'Jana D.']);
  // One surname can begin with the other, which is then said as it is.
  expect(getShortNames(['Jana Nová', 'Jana Nováková'])).toEqual([
    'Jana Nová',
    'Jana Novák.',
  ]);
  // Nothing tells these two apart, and neither gets longer for it.
  expect(getShortNames(['Jana Nová', 'Jana Nová', 'Jana Malá'])).toEqual([
    'Jana N.',
    'Jana N.',
    'Jana M.',
  ]);
});

it('cuts no character in half', () => {
  expect(
    getShortNames(['Jana 🦊🦊', 'Jana 🐻', 'Jana 👩‍👩‍👧x', 'Jana e\u0301va']),
  ).toEqual(['Jana 🦊.', 'Jana 🐻', 'Jana 👩‍👩‍👧.', 'Jana e\u0301.']);
});

describe('how many kinds of drinks leave room for the name', () => {
  const kinds = (
    name: string,
    windowWidth: number,
    {state = 'Live', isAgeStated = false, counts = [3, 1, 2, 1]} = {},
  ) =>
    getDrinkKindCount({
      name,
      state,
      hasLiveDot: state === 'Live',
      isAgeStated,
      counts,
      units: 7,
      windowWidth,
    });
  const CS = {state: 'naposledy 21:40', isAgeStated: true};

  it.each([
    ['a short name', 'Jana', 375, {}, 3],
    ['with an initial', 'Jana N.', 375, {}, 3],
    ['on a narrow screen', 'Jana N.', 320, {}, 3],
    ['a longer one', 'Kristýna', 320, {}, 2],
    ['a long one', 'Magdaléna N.', 320, {}, 1],
    ['with more of the surname', 'Magdaléna Nová.', 375, {}, 2],
    ['with many of each', 'Magdaléna N.', 375, {counts: [12, 10, 11]}, 2],
    // The age takes one of them whatever room there is.
    ['with its age', 'Jana', 414, {state: 'as of 21:40', isAgeStated: true}, 2],
    ['in Czech', 'Jana N.', 375, CS, 2],
    ['in Czech on a narrow screen', 'Jana N.', 320, CS, 1],
    ['with nothing beside it', 'Magdaléna N.', 375, {state: ''}, 3],
    // Never none, which is what the name is then cut off for.
    ['one that never fits', 'Maximiliana-Magdaléna', 320, CS, 1],
    ['of somebody with one kind', 'Jana', 375, {counts: [3]}, 1],
    ['of somebody with none', 'Jana', 320, {...CS, counts: []}, 0],
  ])('%s: %s at %i', (_what, name, width, options, count) => {
    expect(kinds(name, width, options)).toBe(count);
  });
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
