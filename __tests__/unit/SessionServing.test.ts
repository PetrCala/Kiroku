/**
 * The serving helpers behind the capture UI's preset picker
 * (`@libs/SessionEntries/serving`).
 *
 * The rule these encode: an entry stores a serving only when the user chose
 * one, and a reader falls back to `CONST.DRINK_DEFAULTS` otherwise (RFC §4.3).
 * So "does this entry name its own serving?" is a different question from
 * "what serving is this entry", and the timeline needs both.
 */
import {
  getDefaultServing,
  getDrinkServings,
  getEntryServing,
  hasCustomServing,
  isSameServing,
} from '@libs/SessionEntries';
import CONST from '@src/CONST';

describe('getDrinkServings', () => {
  it('offers the type default first', () => {
    const servings = getDrinkServings('beer');
    expect(servings.at(0)).toEqual({
      ml: CONST.DRINK_DEFAULTS.beer.ml,
      abv: CONST.DRINK_DEFAULTS.beer.abv,
    });
  });

  it('offers a short list for every drink type the app knows', () => {
    for (const key of Object.values(CONST.DRINKS.KEYS)) {
      const servings = getDrinkServings(key);
      expect(servings.length).toBeGreaterThan(0);
      // Short on purpose: these are the servings people order, not a
      // catalogue. Anything else goes in through the per-entry edit.
      expect(servings.length).toBeLessThanOrEqual(6);
      for (const serving of servings) {
        expect(serving.ml).toBeGreaterThan(0);
        expect(serving.abv).toBeGreaterThan(0);
        expect(serving.abv).toBeLessThanOrEqual(1);
      }
    }
  });

  it('never hands back the same list object twice', () => {
    // The picker sorts and unshifts into what it gets; a shared array would
    // let one screen mutate `CONST`.
    const first = getDrinkServings('beer');
    first.push({ml: 1, abv: 0.99});
    expect(getDrinkServings('beer')).not.toContainEqual({ml: 1, abv: 0.99});
  });
});

describe('getEntryServing', () => {
  const entry = (overrides: Record<string, unknown> = {}) =>
    ({key: 'beer', ...overrides}) as Parameters<typeof getEntryServing>[0];

  it('prefers what the entry names', () => {
    expect(getEntryServing(entry({volume_ml: 400, abv: 0.07}))).toEqual({
      ml: 400,
      abv: 0.07,
    });
  });

  it('falls back to the type default for each field separately', () => {
    expect(getEntryServing(entry({abv: 0.07}))).toEqual({
      ml: CONST.DRINK_DEFAULTS.beer.ml,
      abv: 0.07,
    });
    expect(getEntryServing(entry({volume_ml: 400}))).toEqual({
      ml: 400,
      abv: CONST.DRINK_DEFAULTS.beer.abv,
    });
  });

  it('is the type default for an entry that names nothing', () => {
    expect(getEntryServing(entry())).toEqual(getDefaultServing('beer'));
  });
});

describe('hasCustomServing', () => {
  const entry = (overrides: Record<string, unknown> = {}) =>
    ({key: 'beer', ...overrides}) as Parameters<typeof hasCustomServing>[0];

  it('is false for an entry that names nothing', () => {
    expect(hasCustomServing(entry())).toBe(false);
  });

  it('is false for an entry that names exactly the default', () => {
    // A backfilled or watch-written entry may carry the defaults explicitly.
    // Showing "500 ml, 5%" on every beer row would be noise.
    expect(
      hasCustomServing(
        entry({
          volume_ml: CONST.DRINK_DEFAULTS.beer.ml,
          abv: CONST.DRINK_DEFAULTS.beer.abv,
        }),
      ),
    ).toBe(false);
  });

  it('is true as soon as either field differs', () => {
    expect(hasCustomServing(entry({volume_ml: 400}))).toBe(true);
    expect(hasCustomServing(entry({abv: 0.07}))).toBe(true);
  });
});

describe('isSameServing', () => {
  it('compares both fields', () => {
    expect(isSameServing({ml: 500, abv: 0.05}, {ml: 500, abv: 0.05})).toBe(
      true,
    );
    expect(isSameServing({ml: 500, abv: 0.05}, {ml: 500, abv: 0.07})).toBe(
      false,
    );
    expect(isSameServing({ml: 500, abv: 0.05}, {ml: 400, abv: 0.05})).toBe(
      false,
    );
  });
});
