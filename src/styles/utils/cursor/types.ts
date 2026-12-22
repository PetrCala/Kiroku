import type {ViewStyle} from 'react-native';

type CursorStylesKeys =
  | 'cursorDefault'
  | 'cursorDisabled'
  | 'cursorPointer'
  | 'cursorAuto'
  | 'cursorText';

type CursorStyles = Record<CursorStylesKeys, Pick<ViewStyle, 'cursor'>>;

export default CursorStyles;
