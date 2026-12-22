import type {ViewStyle} from 'react-native';
import type CursorStyles from './types';

/**
 * Web-only style.
 * NOTE: We are asserting "cursor" to valid react-native types, because it isn't possible to augment "cursor".
 */
const cursor: CursorStyles = {
  cursorDefault: {
    cursor: 'default' as ViewStyle['cursor'],
  },
  cursorDisabled: {
    cursor: 'not-allowed' as ViewStyle['cursor'],
  },
  cursorPointer: {
    cursor: 'pointer',
  },
  cursorAuto: {
    cursor: 'auto',
  },
  cursorText: {
    cursor: 'text' as ViewStyle['cursor'],
  },
};

export default cursor;
