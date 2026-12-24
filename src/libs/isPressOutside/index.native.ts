import type IsPressOutside from './types';

/** iOS and Android end the press themselves: `onPressOut` says so. */
const isPressOutside: IsPressOutside = () => false;

export default isPressOutside;
