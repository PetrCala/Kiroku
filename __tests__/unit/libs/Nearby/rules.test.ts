import {
  getPickedFriendIDs,
  getTakesPartUntil,
  isTurnedOnElsewhere,
  isTurnedOnHere,
} from '@libs/Nearby/rules';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

const HOUR = 60 * 60 * 1000;
const START = 1_790_000_000_000;

const session = (changes: Partial<DrinkingSession>): DrinkingSession => ({
  id: 'session',
  start_time: START,
  type: CONST.SESSION.TYPES.LIVE,
  ongoing: true,
  ...changes,
});

describe('one device', () => {
  const on = {nearby_enabled: true, nearby_device: 'phone'};

  it('is on only on the device it was turned on for', () => {
    expect(isTurnedOnHere(on, 'phone')).toBe(true);
    expect(isTurnedOnElsewhere(on, 'phone')).toBe(false);
    expect(isTurnedOnHere(on, 'tablet')).toBe(false);
    expect(isTurnedOnElsewhere(on, 'tablet')).toBe(true);
  });

  it('is off while this device does not know its id', () => {
    expect(isTurnedOnHere(on, undefined)).toBe(false);
    expect(isTurnedOnHere({nearby_enabled: true}, undefined)).toBe(false);
  });

  it('is off without the switch', () => {
    expect(isTurnedOnHere({nearby_device: 'phone'}, 'phone')).toBe(false);
    expect(isTurnedOnElsewhere({nearby_device: 'phone'}, 'x')).toBe(false);
    expect(isTurnedOnHere(undefined, 'phone')).toBe(false);
  });
});

it('counts only picked people who are still friends', () => {
  expect(
    getPickedFriendIDs({nearby_friends: {kuba: true, former: true}}, [
      'kuba',
      'eva',
    ]),
  ).toEqual(['kuba']);
  expect(getPickedFriendIDs(undefined, ['kuba'])).toEqual([]);
});

describe('getTakesPartUntil', () => {
  it('is three hours from the start while there is no drink', () => {
    expect(getTakesPartUntil(session({}))).toBe(START + 3 * HOUR);
  });

  it('is three hours from the last drink', () => {
    const drinks = {
      [START + HOUR]: {beer: 1},
      [START + 2 * HOUR]: {wine: 1},
    };
    expect(getTakesPartUntil(session({drinks}))).toBe(START + 5 * HOUR);
  });

  it.each([
    ['nothing', undefined],
    ['one that has ended', session({ongoing: undefined})],
    ['a private one', session({visibility: 'private'})],
  ])('is never for %s', (_name, value) => {
    expect(getTakesPartUntil(value)).toBeUndefined();
  });
});
