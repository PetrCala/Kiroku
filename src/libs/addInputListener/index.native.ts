import {BackHandler} from 'react-native';
import type AddInputListener from './types';

/**
 * Android's back button. The newest listener is asked first and one that deals
 * with the press ends it there, so start this when it's needed, not earlier.
 */
const addInputListener: AddInputListener = callback => {
  const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
    callback();
    return false;
  });
  return () => subscription.remove();
};

export default addInputListener;
