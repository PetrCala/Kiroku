import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';

/**
 * Remember whether the size and strength steppers on the session screen are
 * open, on this device only. The next session starts the way this one was left.
 */
function setServingDetailsExpanded(isExpanded: boolean): void {
  Onyx.set(ONYXKEYS.IS_SERVING_DETAILS_EXPANDED, isExpanded);
}

// eslint-disable-next-line import/prefer-default-export
export {setServingDetailsExpanded};
