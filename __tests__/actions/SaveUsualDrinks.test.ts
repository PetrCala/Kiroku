/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds the preferences the way app open delivers them */
/* eslint-disable rulesdir/no-api-in-views -- this test applies the optimistic data of the mocked API.write; it is not a view */

/**
 * Saving the usual drinks, against real Onyx: preferences are merged deeply, so
 * what this pins down is that a cleared pick and a dropped serving are gone
 * from the device too, and that everything else in the preferences stays.
 */
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences, UsualDrinks} from '@src/types/onyx';
import {saveUsualDrinks} from '@userActions/Preferences';

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

jest.mock('@libs/API', () => ({
  write: jest.fn(),
  makeRequestWithSideEffects: jest.fn(),
}));

jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn()},
}));

const mockedWrite = jest.mocked(API.write);
const {KEYS} = CONST.DRINKS;

const FULL: UsualDrinks = {
  order: [KEYS.WINE, KEYS.BEER, KEYS.COCKTAIL],
  order_at: 1_700_000_000_000,
  servings: [
    {key: KEYS.WINE, volume_ml: 200, abv: 0.12},
    {key: KEYS.BEER, volume_ml: 300, abv: 0.05},
  ],
};

/** Save, apply what the write does to this device, and read it back. */
async function save(
  usualDrinks: UsualDrinks,
): Promise<Preferences | undefined> {
  await saveUsualDrinks(usualDrinks);
  const {optimisticData} = mockedWrite.mock.calls.at(-1)?.[2] as {
    optimisticData: OnyxUpdate[];
  };
  await Onyx.update(optimisticData);
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key: ONYXKEYS.PREFERENCES,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  await Onyx.clear();
  await Onyx.set(ONYXKEYS.PREFERENCES, {
    first_day_of_week: 'Monday',
    usual_drinks: FULL,
  });
});

describe('saveUsualDrinks', () => {
  it('sends the whole object through the preferences write', async () => {
    await saveUsualDrinks(FULL);

    expect(mockedWrite).toHaveBeenCalledTimes(1);
    expect(mockedWrite).toHaveBeenCalledWith(
      WRITE_COMMANDS.UPDATE_PREFERENCES,
      {usual_drinks: FULL},
      expect.anything(),
    );
  });

  it('clears the order and the servings on this device', async () => {
    const cleared: UsualDrinks = {order: [], order_at: 5, servings: []};
    const preferences = await save(cleared);

    expect(preferences?.usual_drinks).toEqual(cleared);
    expect(preferences?.first_day_of_week).toBe('Monday');
  });

  it('leaves nothing of a longer pick behind', async () => {
    const shorter: UsualDrinks = {
      order: [KEYS.BEER],
      order_at: 5,
      servings: [{key: KEYS.BEER, volume_ml: 400, abv: 0.05}],
    };

    expect((await save(shorter))?.usual_drinks).toEqual(shorter);
  });
});
