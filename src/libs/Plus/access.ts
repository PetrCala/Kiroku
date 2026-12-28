import {PLUS_FEATURES} from './plan';
import type {PlusFeature, PlusLimitFeature} from './plan';
import type {ResolvedPlan} from './resolvePlan';

/** What a gate is decided from. */
type AccessContext = {
  /** `KIROKU_PLUS`, or what a tester set */
  isPlanOn: boolean;

  plan: ResolvedPlan;

  /** The server or this phone's store says they have Plus */
  hasPlus: boolean;

  /** The server says so */
  hasServerPlus: boolean;
};

function isLimitFeature(feature: PlusFeature): feature is PlusLimitFeature {
  return 'base' in PLUS_FEATURES[feature];
}

/**
 * Whether their Plus counts for this feature. The ones marked in the table go by
 * the server's record alone, or the app would let somebody start what is refused
 * a moment later (docs/premium.md, 6.2).
 */
function hasPlusFor(
  feature: PlusFeature,
  {hasPlus, hasServerPlus}: AccessContext,
): boolean {
  return 'isServerRecordOnly' in PLUS_FEATURES[feature]
    ? hasServerPlus
    : hasPlus;
}

/**
 * Whether somebody can use a feature. With the plan off every gate is open, so
 * this doesn't say whether to show what came with the plan (the coin, the new
 * palettes): that hangs on `isPlanOn`. A feature that isn't built is never open.
 *
 * With `friction` the answer is yes and `limitOf` says how much.
 */
function canUse(feature: PlusFeature, context: AccessContext): boolean {
  const {isBuilt, treatment} = context.plan.features[feature];
  if (!isBuilt) {
    return false;
  }
  return (
    !context.isPlanOn || treatment !== 'locked' || hasPlusFor(feature, context)
  );
}

/** How much of a feature somebody can have. With the plan off, what it was before. */
function limitOf(feature: PlusLimitFeature, context: AccessContext): number {
  const {treatment, free, plus, base} = context.plan.features[feature];
  if (!context.isPlanOn) {
    return base;
  }
  if (treatment === 'free' || hasPlusFor(feature, context)) {
    return plus;
  }
  return treatment === 'friction' ? free : 0;
}

/** Whether there's anything in a feature that somebody without Plus doesn't get. */
function isForSale(feature: PlusFeature, plan: ResolvedPlan): boolean {
  const {isBuilt, treatment} = plan.features[feature];
  if (!isBuilt || treatment === 'free') {
    return false;
  }
  if (treatment === 'friction' && isLimitFeature(feature)) {
    const {free, plus} = plan.features[feature];
    return free < plus;
  }
  return true;
}

/** What Plus gives right now, in the order of the table. For the plan's page. */
function getPerks(plan: ResolvedPlan): PlusFeature[] {
  return (Object.keys(PLUS_FEATURES) as PlusFeature[]).filter(feature =>
    isForSale(feature, plan),
  );
}

export {canUse, getPerks, isForSale, isLimitFeature, limitOf};
export type {AccessContext};
