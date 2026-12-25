import {useOnyx} from 'react-native-onyx';
import {getActiveLab} from '@libs/Plus/lab';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PlusLab} from '@src/types/onyx';

/**
 * What the tester set in the Plus lab, or `undefined` in a build without it.
 * The writes are `PlusLab` in `@userActions/Plus`.
 */
function usePlusLab(): PlusLab | undefined {
  const [lab] = useOnyx(ONYXKEYS.PLUS_LAB, {canBeMissing: true});
  return getActiveLab(lab);
}

export default usePlusLab;
