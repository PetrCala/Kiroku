/** Who can use what, and how much of it (docs/premium.md, 3 and 5.4). */
import {canUse, getPerks, isForSale, limitOf} from '@libs/Plus/access';
import type {AccessContext} from '@libs/Plus/access';
import {PLUS_FEATURES} from '@libs/Plus/plan';
import type {PlusFeature} from '@libs/Plus/plan';
import resolvePlan from '@libs/Plus/resolvePlan';

const plan = resolvePlan(undefined, false);
const FREE: AccessContext = {
  isPlanOn: true,
  plan,
  hasPlus: false,
  hasServerPlus: false,
};
const PLUS: AccessContext = {...FREE, hasPlus: true, hasServerPlus: true};
/** Paid a moment ago: the phone knows and the server doesn't yet. */
const JUST_PAID: AccessContext = {...FREE, hasPlus: true};

const features = Object.keys(PLUS_FEATURES) as PlusFeature[];
const built = features.filter(feature => PLUS_FEATURES[feature].isBuilt);

describe('with the plan off', () => {
  const off = {...FREE, isPlanOn: false};

  it.each(built)('%s is open to everybody', feature => {
    expect(canUse(feature, off)).toBe(true);
  });

  it('every limit is what it was before Plus', () => {
    expect(limitOf('OWN_CREWS', off)).toBe(20);
    expect(limitOf('SESSION_PHOTOS', off)).toBe(20);
    expect(limitOf('SHARED_SESSION_PEOPLE', off)).toBe(40);
    // For somebody who pays as well: nobody has more than before.
    expect(limitOf('SESSION_PHOTOS', {...PLUS, isPlanOn: false})).toBe(20);
  });
});

describe('with the plan on', () => {
  it('locks what is locked, except with Plus', () => {
    const locked = built.filter(
      feature => PLUS_FEATURES[feature].treatment === 'locked',
    );
    expect(locked).toHaveLength(4);
    locked.forEach(feature => {
      expect(canUse(feature, FREE)).toBe(false);
      expect(canUse(feature, PLUS)).toBe(true);
      expect(canUse(feature, JUST_PAID)).toBe(true);
    });
  });

  it('lets everybody use what has a limit, up to it', () => {
    expect(canUse('OWN_CREWS', FREE)).toBe(true);
    expect(limitOf('OWN_CREWS', FREE)).toBe(1);
    expect(limitOf('OWN_CREWS', PLUS)).toBe(20);
    expect(limitOf('SESSION_PHOTOS', FREE)).toBe(20);
    expect(limitOf('SESSION_PHOTOS', PLUS)).toBe(40);
  });

  it('gives everybody all of what is free', () => {
    expect(limitOf('SHARED_SESSION_PEOPLE', FREE)).toBe(40);
  });

  it('gives nothing of a locked limit without Plus', () => {
    const lockedPlan = resolvePlan(
      {features: {OWN_CREWS: {treatment: 'locked'}}},
      false,
    );
    const context = {...FREE, plan: lockedPlan};
    expect(canUse('OWN_CREWS', context)).toBe(false);
    expect(limitOf('OWN_CREWS', context)).toBe(0);
    expect(limitOf('OWN_CREWS', {...PLUS, plan: lockedPlan})).toBe(20);
  });

  it("goes by the server's record for the limits", () => {
    expect(limitOf('OWN_CREWS', JUST_PAID)).toBe(1);
    expect(limitOf('SESSION_PHOTOS', JUST_PAID)).toBe(20);
  });
});

it.each(features.filter(feature => !PLUS_FEATURES[feature].isBuilt))(
  "%s isn't built, so nobody has it",
  feature => {
    expect(canUse(feature, PLUS)).toBe(false);
    expect(canUse(feature, {...PLUS, isPlanOn: false})).toBe(false);
    expect(isForSale(feature, plan)).toBe(false);
  },
);

describe('getPerks', () => {
  it('names what Plus gives, in the order of the table', () => {
    expect(getPerks(plan)).toEqual([
      'AD_FREE',
      'EXTRA_PALETTES',
      'CUSTOM_PALETTE',
      'PLUS_COIN',
      'OWN_CREWS',
      'SESSION_PHOTOS',
    ]);
  });

  it('drops what is free right now, and a limit that is the same for all', () => {
    const changed = resolvePlan(
      {
        features: {
          CUSTOM_PALETTE: {treatment: 'free'},
          SESSION_PHOTOS: {free: 40, plus: 40},
          SHARED_SESSION_PEOPLE: {treatment: 'friction'},
        },
      },
      false,
    );
    expect(getPerks(changed)).toEqual([
      'AD_FREE',
      'EXTRA_PALETTES',
      'PLUS_COIN',
      'OWN_CREWS',
      'SHARED_SESSION_PEOPLE',
    ]);
  });
});
