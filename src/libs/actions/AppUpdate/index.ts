import Onyx from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import updateApp from './updateApp';

function setIsAppInBeta(isBeta: boolean) {
  Onyx.set(ONYXKEYS.IS_BETA, isBeta);
}

export {setIsAppInBeta, updateApp};
