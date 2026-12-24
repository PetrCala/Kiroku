import type IsPressOutside from './types';

/**
 * How far past the button's edge a finger may roll before it has left, which
 * is what iOS and Android allow too (`pressRetentionOffset`).
 */
const RETENTION_OFFSET = 20;

/** The browser keeps a press going until release, wherever the finger is. */
const isPressOutside: IsPressOutside = ({nativeEvent}, {width, height}) =>
  nativeEvent.locationX < -RETENTION_OFFSET ||
  nativeEvent.locationY < -RETENTION_OFFSET ||
  nativeEvent.locationX > width + RETENTION_OFFSET ||
  nativeEvent.locationY > height + RETENTION_OFFSET;

export default isPressOutside;
