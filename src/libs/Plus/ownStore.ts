import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
import type {PlusLab} from '@src/types/onyx';

/** The stores a subscription can be bought in and is ended in. */
type PlusStore = 'APP_STORE' | 'PLAY_STORE';

/** The store of this phone. On the web, where nothing is sold, there's none. */
function getOwnStore(): PlusStore | undefined {
  switch (getPlatform()) {
    case CONST.PLATFORM.IOS:
      return 'APP_STORE';
    case CONST.PLATFORM.ANDROID:
      return 'PLAY_STORE';
    case CONST.PLATFORM.WEB:
    default:
      return undefined;
  }
}

/** Whether Plus can be bought in this app: not on the web, except to pretend. */
function isSoldHere(lab: PlusLab | undefined): boolean {
  return !!getOwnStore() || lab?.store?.isOn === true;
}

export {getOwnStore, isSoldHere};
export type {PlusStore};
