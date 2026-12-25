import type {PlusLimitFeature} from '@libs/Plus/plan';
import usePlus from './usePlus';

/** How much of one feature they can have. Today's number while the plan is off. */
function usePlusLimit(feature: PlusLimitFeature): number {
  return usePlus().limitOf(feature);
}

export default usePlusLimit;
