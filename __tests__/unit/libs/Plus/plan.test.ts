/**
 * The table of Kiroku Plus is edited by hand, so this holds the parts of it that
 * a slip would break without a word: what the limits were before Plus, and the
 * ranges its own numbers have to be in.
 */
import {
  PLUS_ADS,
  PLUS_FEATURES,
  PLUS_NUDGE_RANGES,
  PLUS_NUDGES,
} from '@libs/Plus/plan';
import type {FeatureRow, LimitRow} from '@libs/Plus/plan';
import CONST from '@src/CONST';

const rows: Array<[string, FeatureRow | LimitRow]> =
  Object.entries(PLUS_FEATURES);

describe('the plan table', () => {
  it('knows what each limit was before Plus', () => {
    expect(PLUS_FEATURES.OWN_CREWS.base).toBe(
      CONST.GROUP.MAX_GROUPS_PER_PERSON,
    );
    expect(PLUS_FEATURES.SESSION_PHOTOS.base).toBe(CONST.SESSION_PHOTO_LIMIT);
    expect(PLUS_FEATURES.SHARED_SESSION_PEOPLE.base).toBe(
      CONST.SHARED_SESSION.MAX_MEMBERS,
    );
  });

  it.each(rows)('has a row for %s that makes sense', (_name, row) => {
    expect(row.allowed).toContain(row.treatment);
    if (!('base' in row)) {
      return;
    }
    expect(row.free).toBeLessThanOrEqual(row.plus);
    expect(row.free).toBeGreaterThanOrEqual(row.freeRange[0]);
    expect(row.free).toBeLessThanOrEqual(row.freeRange[1]);
    expect(row.plus).toBeGreaterThanOrEqual(row.plusRange[0]);
    expect(row.plus).toBeLessThanOrEqual(row.plusRange[1]);
  });

  it('has the numbers of the ads in their ranges', () => {
    const groups: Array<
      [Record<string, unknown>, Record<string, readonly [number, number]>]
    > = [
      [PLUS_NUDGES.quiet, PLUS_NUDGE_RANGES.quiet],
      [PLUS_NUDGES.surfaces.HOME_CARD, PLUS_NUDGE_RANGES.surfaces.HOME_CARD],
      [PLUS_NUDGES.surfaces.FEED_CARD, PLUS_NUDGE_RANGES.surfaces.FEED_CARD],
      [
        PLUS_NUDGES.surfaces.FULL_SCREEN,
        PLUS_NUDGE_RANGES.surfaces.FULL_SCREEN,
      ],
    ];
    groups.forEach(([values, ranges]) =>
      Object.entries(ranges).forEach(([name, [min, max]]) => {
        expect(values[name]).toBeGreaterThanOrEqual(min);
        expect(values[name]).toBeLessThanOrEqual(max);
      }),
    );
  });

  it('advertises only what is built', () => {
    Object.values(PLUS_ADS).forEach(({feature}) =>
      expect(PLUS_FEATURES[feature].isBuilt).toBe(true),
    );
  });

  it('ships off, on internal installs too', () => {
    expect(CONST.FEATURES.KIROKU_PLUS).toBe(false);
    expect(CONST.FEATURES.KIROKU_PLUS_B).toBe(false);
    expect(CONST.INTERNAL_BUILD_FEATURES).not.toHaveProperty('KIROKU_PLUS');
    expect(CONST.INTERNAL_BUILD_FEATURES).not.toHaveProperty('KIROKU_PLUS_B');
  });
});
