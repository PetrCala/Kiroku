import type {
  ImageStyle,
  PressableStateCallbackType,
  StyleProp,
  TextStyle,
  ViewStyle,
} from 'react-native';
import type {ValueOf} from 'type-fest';
import type colors from '@styles/theme/colors';
import type variables from '@styles/variables';
import type CONST from '@src/CONST';

type AllStyles = ViewStyle | TextStyle | ImageStyle;
type ParsableStyle =
  | StyleProp<ViewStyle>
  | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);

type ColorValue = ValueOf<typeof colors>;
type AvatarSizeName = ValueOf<typeof CONST.AVATAR_SIZE>;
type AvatarSizeValue = ValueOf<
  Pick<
    typeof variables,
    | 'avatarSizeNormal'
    | 'avatarSizeSmallSubscript'
    | 'avatarSizeMidSubscript'
    | 'avatarSizeSubscript'
    | 'avatarSizeSmall'
    | 'avatarSizeSmaller'
    | 'avatarSizeXLarge'
    | 'avatarSizeLarge'
    | 'avatarSizeMedium'
    | 'avatarSizeLargeBordered'
    | 'avatarSizeHeader'
    | 'avatarSizeMentionIcon'
    | 'avatarSizeSmallNormal'
  >
>;

type AvatarStyle = {
  width: number;
  height: number;
  borderRadius: number;
  backgroundColor: string;
};

type ButtonStateName = ValueOf<typeof CONST.BUTTON_STATES>;
type AvatarSize = {width: number};

type SVGAvatarColorStyle = {backgroundColor: ColorValue; fill: ColorValue};
type WorkspaceColorStyle = {backgroundColor: ColorValue; fill: ColorValue};
type EreceiptColorStyle = {backgroundColor: ColorValue; color: ColorValue};
type TextColorStyle = {color: string};

export type {
  AllStyles,
  ParsableStyle,
  ColorValue,
  AvatarSizeName,
  AvatarSizeValue,
  AvatarStyle,
  ButtonStateName,
  AvatarSize,
  WorkspaceColorStyle,
  EreceiptColorStyle,
  TextColorStyle,
  SVGAvatarColorStyle,
};
