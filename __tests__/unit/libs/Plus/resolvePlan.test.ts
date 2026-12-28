/* eslint-disable @typescript-eslint/naming-convention -- the names are those of config/plus_plan */

/**
 * The plan that comes out of the table and a remote override
 * (docs/premium.md, 5). The vectors are the same file in kiroku-api, so the two
 * can't come to different limits.
 */
import {limitOf} from '@libs/Plus/access';
import {PLUS_FEATURES, PLUS_NUDGES} from '@libs/Plus/plan';
import type {PlusFeature, PlusLimitFeature} from '@libs/Plus/plan';
import resolvePlan from '@libs/Plus/resolvePlan';
import vectors from '../../../fixtures/plusPlanVectors.json';

const DEFAULT_PLAN = resolvePlan(undefined, false);

describe('the vectors shared with kiroku-api', () => {
  it.each(vectors.cases.map(vector => [vector.name, vector] as const))(
    '%s',
    (_name, vector) => {
      const plan = resolvePlan(vector.override, vector.isVariantB);
      const feature = vector.feature as PlusLimitFeature;
      const getLimit = (hasPlus: boolean) =>
        limitOf(feature, {
          isPlanOn: true,
          plan,
          hasPlus,
          hasServerPlus: hasPlus,
        });

      expect(plan.features[feature].treatment).toBe(vector.treatment);
      expect(getLimit(false)).toBe(vector.limitFree);
      expect(getLimit(true)).toBe(vector.limitPlus);
    },
  );
});

describe('resolvePlan', () => {
  it('is the table when nothing overrides it', () => {
    (Object.keys(PLUS_FEATURES) as PlusFeature[]).forEach(feature => {
      const {treatment, isBuilt} = PLUS_FEATURES[feature];
      expect(DEFAULT_PLAN.features[feature]).toMatchObject({
        treatment,
        isBuilt,
      });
    });
    expect(DEFAULT_PLAN.nudges).toEqual(PLUS_NUDGES);
  });

  it.each<[unknown]>([
    [null],
    [undefined],
    [''],
    ['off'],
    [0],
    [[]],
    [{features: null, nudges: 1, variant_b: 'b'}],
    [{features: {OWN_CREWS: 3, NOPE: {}}, nudges: {quiet: [], surfaces: null}}],
    [{nudges: {surfaces: {HOME_CARD: 'no', NOPE: {is_on: false}}}}],
  ])('takes %j for no override at all', override => {
    expect(resolvePlan(override, false)).toEqual(DEFAULT_PLAN);
    expect(resolvePlan(override, true)).toEqual(DEFAULT_PLAN);
  });

  it("can't switch on a feature that isn't built", () => {
    const plan = resolvePlan(
      {features: {DEEP_STATS: {treatment: 'free'}}},
      false,
    );
    expect(plan.features.DEEP_STATS).toEqual({
      treatment: 'locked',
      isBuilt: false,
    });
  });

  it("can't free the coin", () => {
    const plan = resolvePlan(
      {features: {PLUS_COIN: {treatment: 'free'}}},
      false,
    );
    expect(plan.features.PLUS_COIN.treatment).toBe('locked');
  });

  it('puts what a tester picked on top of both balances', () => {
    const override = {
      features: {SESSION_PHOTOS: {treatment: 'free'}},
      nudges: {level: 'gentle'},
      variant_b: {features: {SESSION_PHOTOS: {treatment: 'free'}}},
    };
    const plan = resolvePlan(override, true, {
      features: {SESSION_PHOTOS: {treatment: 'friction'}},
      nudges: {level: 'off'},
    });
    expect(plan.features.SESSION_PHOTOS.treatment).toBe('friction');
    expect(plan.nudges.level).toBe('off');
  });
});

describe('the pace of the ads', () => {
  it('takes whole numbers in their range and nothing else', () => {
    const plan = resolvePlan(
      {
        nudges: {
          quiet: {
            after_drink_hours: 5,
            first_days: 0,
            first_sessions: 2.5,
            between_hours: 48,
          },
          surfaces: {
            HOME_CARD: {is_on: 'yes', cooldown_days: '7', max_per_30_days: 9},
            FEED_CARD: {is_on: false, every: 4, first_after: 2},
          },
        },
      },
      false,
    );
    // Never under six hours after a drink, whatever the override says.
    expect(plan.nudges.quiet).toEqual({
      after_drink_hours: 8,
      first_days: 0,
      first_sessions: 3,
      between_hours: 48,
    });
    expect(plan.nudges.surfaces.HOME_CARD).toEqual({
      is_on: true,
      cooldown_days: 4,
      max_per_30_days: 9,
    });
    expect(plan.nudges.surfaces.FEED_CARD).toEqual({
      ...PLUS_NUDGES.surfaces.FEED_CARD,
      is_on: false,
      first_after: 2,
    });
  });

  it('comes from variant B for whoever has it', () => {
    const override = {
      nudges: {surfaces: {HOME_CARD: {cooldown_days: 5, max_per_30_days: 5}}},
      variant_b: {nudges: {surfaces: {HOME_CARD: {cooldown_days: 2}}}},
    };
    expect(
      resolvePlan(override, false).nudges.surfaces.HOME_CARD.cooldown_days,
    ).toBe(5);
    expect(resolvePlan(override, true).nudges.surfaces.HOME_CARD).toEqual({
      is_on: true,
      cooldown_days: 2,
      max_per_30_days: 5,
    });
  });

  it('is half as often on gentle', () => {
    const {surfaces} = resolvePlan({nudges: {level: 'gentle'}}, false).nudges;
    expect(surfaces.HOME_CARD).toEqual({
      is_on: true,
      cooldown_days: 8,
      max_per_30_days: 3,
    });
    expect(surfaces.FEED_CARD).toMatchObject({cooldown_days: 6, every: 24});
    expect(surfaces.FULL_SCREEN).toEqual({
      is_on: true,
      cooldown_days: 20,
      max_per_30_days: 1,
    });
  });

  it('is twice as often on pushy, with room left in the feed', () => {
    const {surfaces, quiet} = resolvePlan(
      {nudges: {level: 'pushy', surfaces: {HOME_CARD: {cooldown_days: 1}}}},
      false,
    ).nudges;
    expect(surfaces.HOME_CARD).toEqual({
      is_on: true,
      cooldown_days: 1,
      max_per_30_days: 12,
    });
    expect(surfaces.FEED_CARD).toMatchObject({cooldown_days: 2, every: 6});
    expect(surfaces.FULL_SCREEN).toEqual({
      is_on: true,
      cooldown_days: 5,
      max_per_30_days: 4,
    });
    // The dial doesn't touch when they keep quiet.
    expect(quiet).toEqual(PLUS_NUDGES.quiet);

    const tight = resolvePlan(
      {nudges: {level: 'pushy', surfaces: {FEED_CARD: {every: 5}}}},
      false,
    );
    expect(tight.nudges.surfaces.FEED_CARD.every).toBe(5);
  });

  it('is nothing at all on off', () => {
    const {surfaces} = resolvePlan({nudges: {level: 'off'}}, false).nudges;
    expect(Object.values(surfaces).map(({is_on}) => is_on)).toEqual([
      false,
      false,
      false,
    ]);
  });
});
