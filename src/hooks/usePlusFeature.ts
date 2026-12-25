import type {PlusFeature} from '@libs/Plus/plan';
import usePlus from './usePlus';

/** Whether they can use one feature of Kiroku Plus. True while the plan is off. */
function usePlusFeature(feature: PlusFeature): boolean {
  return usePlus().canUse(feature);
}

export default usePlusFeature;
