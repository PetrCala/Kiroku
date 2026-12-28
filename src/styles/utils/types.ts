import type {
  ImageStyle,
  PressableStateCallbackType,
  StyleProp,
  TextStyle,
  ViewStyle,
} from 'react-native';
import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';

type AllStyles = ViewStyle | TextStyle | ImageStyle;
type ParsableStyle =
  | StyleProp<ViewStyle>
  | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);

type ButtonStateName = ValueOf<typeof CONST.BUTTON_STATES>;

type TextColorStyle = {color: string};

export type {AllStyles, ParsableStyle, ButtonStateName, TextColorStyle};
