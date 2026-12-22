import ReactNativeHapticFeedback from 'react-native-haptic-feedback';
import type HapticFeedback from './types';

const hapticFeedback: HapticFeedback = {
  press: () => {
    ReactNativeHapticFeedback.trigger('impactLight', {
      enableVibrateFallback: true,
    });
  },
  longPress: () => {
    ReactNativeHapticFeedback.trigger('impactHeavy', {
      enableVibrateFallback: true,
    });
  },
};

export default hapticFeedback;
