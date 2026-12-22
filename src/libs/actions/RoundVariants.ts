import Onyx from 'react-native-onyx';
import CONFIG from '@src/CONFIG';
import ONYXKEYS from '@src/ONYXKEYS';
import type {RoundVariants} from '@src/types/onyx';

/** Whether this build may switch between the round controls being compared. */
function areRoundVariantsSwitchable(): boolean {
  return CONFIG.IS_IN_DEVELOPMENT || CONFIG.IS_IN_ADHOC;
}

/** Pick a round control to try. Does nothing outside dev and ad-hoc builds. */
function setRoundVariants(variants: RoundVariants): void {
  if (!areRoundVariantsSwitchable()) {
    return;
  }
  Onyx.merge(ONYXKEYS.ROUND_VARIANTS, variants);
}

export {areRoundVariantsSwitchable, setRoundVariants};
