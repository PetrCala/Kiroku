import {useOnyx} from 'react-native-onyx';
import {areRoundVariantsSwitchable} from '@userActions/RoundVariants';
import ONYXKEYS from '@src/ONYXKEYS';
import type {RoundVariants} from '@src/types/onyx';

const DEFAULT_VARIANTS: Required<RoundVariants> = {
  roundControl: 'button',
  absentDrinks: 'step',
};

/**
 * Which round controls to show while two of each are being compared. The
 * test tools' choice counts in dev and ad-hoc builds and takes effect at once;
 * every other build has the defaults.
 */
function useRoundVariants(): Required<RoundVariants> {
  const [chosen] = useOnyx(ONYXKEYS.ROUND_VARIANTS, {canBeMissing: true});
  if (!chosen || !areRoundVariantsSwitchable()) {
    return DEFAULT_VARIANTS;
  }
  return {
    roundControl: chosen.roundControl ?? DEFAULT_VARIANTS.roundControl,
    absentDrinks: chosen.absentDrinks ?? DEFAULT_VARIANTS.absentDrinks,
  };
}

export default useRoundVariants;
