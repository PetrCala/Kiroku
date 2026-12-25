import useFeatureFlag from './useFeatureFlag';
import usePlusLab from './usePlusLab';

/**
 * Whether Kiroku Plus is there at all: the `KIROKU_PLUS` flag, or what a tester
 * set. For what only needs to know that; everything else is in `usePlus`.
 */
function useIsPlusPlanOn(): boolean {
  const isFlagOn = useFeatureFlag('KIROKU_PLUS');
  const plan = usePlusLab()?.plan;
  return plan ? plan === 'on' : isFlagOn;
}

export default useIsPlusPlanOn;
