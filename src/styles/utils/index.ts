import type {
  Animated,
  ColorValue,
  DimensionValue,
  ImageStyle,
  PressableStateCallbackType,
  StyleProp,
  TextStyle,
  ViewStyle,
} from 'react-native';
import type {EdgeInsets} from 'react-native-safe-area-context';
import type {ValueOf} from 'type-fest';
import type ImageSVGProps from '@components/ImageSVG/types';
// eslint-disable-next-line no-restricted-imports
import {defaultTheme} from '@styles/theme';
import type {Color, ThemeColors} from '@styles/theme/types';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {StyledSafeAreaInsets} from '@hooks/useStyledSafeAreaInsets';
import type {Theme as RNCalendarsTheme} from 'react-native-calendars/src/types';
import type {MarkingProps} from 'react-native-calendars/src/calendar/day/marking';
import type {SessionsCalendarMarking} from '@components/SessionsCalendar/DayComponent/types';
import {
  getDerivedSwatchBorderColor,
  isLightHex,
  mixHex,
} from '@libs/SessionColorPalettes';
import {defaultStyles} from '..';
import type {ThemeStyles} from '..';
import FontUtils from './FontUtils';
import createModalStyleUtils from './generators/ModalStyleUtils';
import getNavigationModalCardStyle from './getNavigationModalCardStyles';
import getCardStyles from './cardStyles';
import createTooltipStyleUtils from './generators/TooltipStyleUtils';
import type {
  AllStyles,
  AvatarSize,
  AvatarSizeName,
  AvatarSizeValue,
  AvatarStyle,
  ButtonStateName,
  ParsableStyle,
  TextColorStyle,
  SVGAvatarColorStyle,
} from './types';

const avatarBorderSizes: Partial<Record<AvatarSizeName, number>> = {
  [CONST.AVATAR_SIZE.SMALL_SUBSCRIPT]: variables.componentBorderRadiusSmall,
  [CONST.AVATAR_SIZE.MID_SUBSCRIPT]: variables.componentBorderRadiusSmall,
  [CONST.AVATAR_SIZE.SUBSCRIPT]: variables.componentBorderRadiusMedium,
  [CONST.AVATAR_SIZE.SMALLER]: variables.componentBorderRadiusMedium,
  [CONST.AVATAR_SIZE.SMALL]: variables.componentBorderRadiusMedium,
  [CONST.AVATAR_SIZE.HEADER]: variables.componentBorderRadiusMedium,
  [CONST.AVATAR_SIZE.DEFAULT]: variables.componentBorderRadiusNormal,
  [CONST.AVATAR_SIZE.MEDIUM]: variables.componentBorderRadiusLarge,
  [CONST.AVATAR_SIZE.LARGE]: variables.componentBorderRadiusLarge,
  [CONST.AVATAR_SIZE.XLARGE]: variables.componentBorderRadiusLarge,
  [CONST.AVATAR_SIZE.LARGE_BORDERED]: variables.componentBorderRadiusRounded,
  [CONST.AVATAR_SIZE.SMALL_NORMAL]: variables.componentBorderRadiusMedium,
};

const avatarSizes: Record<AvatarSizeName, AvatarSizeValue> = {
  [CONST.AVATAR_SIZE.DEFAULT]: variables.avatarSizeNormal,
  [CONST.AVATAR_SIZE.SMALL_SUBSCRIPT]: variables.avatarSizeSmallSubscript,
  [CONST.AVATAR_SIZE.MID_SUBSCRIPT]: variables.avatarSizeMidSubscript,
  [CONST.AVATAR_SIZE.SUBSCRIPT]: variables.avatarSizeSubscript,
  [CONST.AVATAR_SIZE.SMALL]: variables.avatarSizeSmall,
  [CONST.AVATAR_SIZE.SMALLER]: variables.avatarSizeSmaller,
  [CONST.AVATAR_SIZE.LARGE]: variables.avatarSizeLarge,
  [CONST.AVATAR_SIZE.XLARGE]: variables.avatarSizeXLarge,
  [CONST.AVATAR_SIZE.MEDIUM]: variables.avatarSizeMedium,
  [CONST.AVATAR_SIZE.LARGE_BORDERED]: variables.avatarSizeLargeBordered,
  [CONST.AVATAR_SIZE.HEADER]: variables.avatarSizeHeader,
  [CONST.AVATAR_SIZE.MENTION_ICON]: variables.avatarSizeMentionIcon,
  [CONST.AVATAR_SIZE.SMALL_NORMAL]: variables.avatarSizeSmallNormal,
};

const avatarFontSizes: Partial<Record<AvatarSizeName, number>> = {
  [CONST.AVATAR_SIZE.DEFAULT]: variables.fontSizeNormal,
  [CONST.AVATAR_SIZE.SMALL_SUBSCRIPT]: variables.fontSizeExtraSmall,
  [CONST.AVATAR_SIZE.MID_SUBSCRIPT]: variables.fontSizeExtraSmall,
  [CONST.AVATAR_SIZE.SUBSCRIPT]: variables.fontSizeExtraSmall,
  [CONST.AVATAR_SIZE.SMALL]: variables.fontSizeSmall,
  [CONST.AVATAR_SIZE.SMALLER]: variables.fontSizeExtraSmall,
  [CONST.AVATAR_SIZE.LARGE]: variables.fontSizeXLarge,
  [CONST.AVATAR_SIZE.MEDIUM]: variables.fontSizeMedium,
  [CONST.AVATAR_SIZE.LARGE_BORDERED]: variables.fontSizeXLarge,
};

const avatarBorderWidths: Partial<Record<AvatarSizeName, number>> = {
  [CONST.AVATAR_SIZE.DEFAULT]: 3,
  [CONST.AVATAR_SIZE.SMALL_SUBSCRIPT]: 2,
  [CONST.AVATAR_SIZE.MID_SUBSCRIPT]: 2,
  [CONST.AVATAR_SIZE.SUBSCRIPT]: 2,
  [CONST.AVATAR_SIZE.SMALL]: 2,
  [CONST.AVATAR_SIZE.SMALLER]: 2,
  [CONST.AVATAR_SIZE.LARGE]: 4,
  [CONST.AVATAR_SIZE.MEDIUM]: 3,
  [CONST.AVATAR_SIZE.LARGE_BORDERED]: 4,
};

/**
 * Converts a color in hexadecimal notation into RGB notation.
 *
 * @param hexadecimal A color in hexadecimal notation.
 * @returns `undefined` if the input color is not in hexadecimal notation. Otherwise, the RGB components of the input color.
 */
function hexadecimalToRGBArray(hexadecimal: string): number[] | undefined {
  const components = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(
    hexadecimal,
  );

  if (components === null) {
    return undefined;
  }

  return components.slice(1).map(component => parseInt(component, 16));
}

/**
 * Converts a color in RGBA notation to an equivalent color in RGB notation.
 *
 * @param foregroundRGB The three components of the foreground color in RGB notation.
 * @param backgroundRGB The three components of the background color in RGB notation.
 * @param opacity The desired opacity of the foreground color.
 * @returns The RGB components of the RGBA color converted to RGB.
 */
function convertRGBAToRGB(
  foregroundRGB: number[],
  backgroundRGB: number[],
  opacity: number,
): number[] {
  const [foregroundRed, foregroundGreen, foregroundBlue] = foregroundRGB;
  const [backgroundRed, backgroundGreen, backgroundBlue] = backgroundRGB;

  return [
    (1 - opacity) * backgroundRed + opacity * foregroundRed,
    (1 - opacity) * backgroundGreen + opacity * foregroundGreen,
    (1 - opacity) * backgroundBlue + opacity * foregroundBlue,
  ];
}

/**
 * Converts three unit values to the three components of a color in RGB notation.
 *
 * @param red A unit value representing the first component of a color in RGB notation.
 * @param green A unit value representing the second component of a color in RGB notation.
 * @param blue A unit value representing the third component of a color in RGB notation.
 * @returns An array with the three components of a color in RGB notation.
 */
function convertUnitValuesToRGB(
  red: number,
  green: number,
  blue: number,
): number[] {
  return [
    Math.floor(red * 255),
    Math.floor(green * 255),
    Math.floor(blue * 255),
  ];
}

/**
 * Converts the three components of a color in RGB notation to three unit values.
 *
 * @param red The first component of a color in RGB notation.
 * @param green The second component of a color in RGB notation.
 * @param blue The third component of a color in RGB notation.
 * @returns An array with three unit values representing the components of a color in RGB notation.
 */
function convertRGBToUnitValues(
  red: number,
  green: number,
  blue: number,
): number[] {
  return [red / 255, green / 255, blue / 255];
}

/**
 * Matches an RGBA or RGB color value and extracts the color components.
 *
 * @param color - The RGBA or RGB color value to match and extract components from.
 * @returns An array containing the extracted color components [red, green, blue, alpha].
 *
 * Returns null if the input string does not match the pattern.
 */
function extractValuesFromRGB(color: string): number[] | null {
  const rgbaPattern =
    /rgba?\((?<r>[.\d]+)[, ]+(?<g>[.\d]+)[, ]+(?<b>[.\d]+)(?:\s?[,/]\s?(?<a>[.\d]+%?))?\)$/i;
  const matchRGBA = color.match(rgbaPattern);
  if (matchRGBA) {
    const [, red, green, blue, alpha] = matchRGBA;
    return [
      parseInt(red, 10),
      parseInt(green, 10),
      parseInt(blue, 10),
      alpha ? parseFloat(alpha) : 1,
    ];
  }

  return null;
}

/**
 * Return the style size from an avatar size constant
 */
function getAvatarSize(size: AvatarSizeName): number {
  return avatarSizes[size];
}

/**
 * Return the width style from an avatar size constant
 */
function getAvatarWidthStyle(size: AvatarSizeName): ViewStyle {
  const avatarSize = getAvatarSize(size);
  return {
    width: avatarSize,
  };
}

/**
 * Get Font size of '+1' text on avatar overlay
 */
function getAvatarExtraFontSizeStyle(size: AvatarSizeName): TextStyle {
  return {
    fontSize: avatarFontSizes[size],
  };
}

/**
 * Get Bordersize of Avatar based on avatar size
 */
function getAvatarBorderWidth(size: AvatarSizeName): ViewStyle {
  return {
    borderWidth: avatarBorderWidths[size],
  };
}

/**
 * Return the border radius for an avatar
 */
function getAvatarBorderRadius(size: AvatarSizeName, type?: string): ViewStyle {
  if (type === CONST.ICON_TYPE_AVATAR) {
    return {borderRadius: avatarBorderSizes[size]};
  }

  // Default to rounded border
  return {borderRadius: variables.buttonBorderRadius};
}

/**
 * Return the border style for an avatar
 */
function getAvatarBorderStyle(size: AvatarSizeName, type: string): ViewStyle {
  return {
    overflow: 'hidden',
    ...getAvatarBorderRadius(size, type),
  };
}

/**
 * Helper method to return formatted backgroundColor and fill styles
 */
function getBackgroundColorAndFill(
  backgroundColor: string,
  fill: string,
): SVGAvatarColorStyle {
  return {backgroundColor, fill};
}

type SafeAreaPadding = {
  paddingTop: number;
  paddingBottom: number;
  paddingLeft: number;
  paddingRight: number;
};

/**
 * Takes safe area insets and returns padding to use for a View
 */
function getSafeAreaPadding(
  insets?: EdgeInsets,
  insetsPercentage: number = variables.safeInsertPercentage,
): SafeAreaPadding {
  return {
    paddingTop: insets?.top ?? 0,
    paddingBottom: (insets?.bottom ?? 0) * insetsPercentage,
    paddingLeft: (insets?.left ?? 0) * insetsPercentage,
    paddingRight: (insets?.right ?? 0) * insetsPercentage,
  };
}

/**
 * Returns auto grow text input style
 */
function getWidthStyle(width: DimensionValue): Pick<ViewStyle, 'width'> {
  return {
    width,
  };
}

/**
 * Returns a style with backgroundColor and borderColor set to the same color
 */
function getBackgroundAndBorderStyle(
  backgroundColor: ColorValue | undefined,
): ViewStyle {
  return {
    backgroundColor,
    borderColor: backgroundColor,
  };
}

/**
 * Returns a style with the specified backgroundColor
 */
function getBackgroundColorStyle(backgroundColor: ColorValue): ViewStyle {
  return {
    backgroundColor,
  };
}

/**
 * Returns a style for text color
 */
function getTextColorStyle(color: string): TextColorStyle {
  return {
    color,
  };
}

/**
 * Returns a style with the specified borderColor
 */
function getBorderColorStyle(borderColor: string): ViewStyle {
  return {
    borderColor,
  };
}

/**
 * Returns the width style for the wordmark logo on the sign in page
 */
function getSignUpLogoWidthStyle(
  isSmallScreenWidth: boolean,
  environment: ValueOf<typeof CONST.ENVIRONMENT>,
): ViewStyle {
  if (environment === CONST.ENVIRONMENT.DEV) {
    return isSmallScreenWidth
      ? {width: variables.signInLogoWidthPill}
      : {width: variables.signInLogoWidthLargeScreenPill};
  }
  if (environment === CONST.ENVIRONMENT.STAGING) {
    return isSmallScreenWidth
      ? {width: variables.signInLogoWidthPill}
      : {width: variables.signInLogoWidthLargeScreenPill};
  }
  if (environment === CONST.ENVIRONMENT.PROD) {
    return isSmallScreenWidth
      ? {width: variables.signInLogoSize}
      : {width: variables.signInLogoWidthLargeScreen};
  }
  return isSmallScreenWidth
    ? {width: variables.signInLogoWidthPill}
    : {width: variables.signInLogoWidthLargeScreenPill};
}

function getSignUpSafeAreaPadding(
  insets: StyledSafeAreaInsets,
  isSmallScreenWidth: boolean,
): ViewStyle {
  return getSafeAreaPadding(
    {
      ...insets,
      bottom: 0,
      right: 0,
      left: 0,
      top: isSmallScreenWidth ? 0 : insets.paddingTop,
    },
    1,
  );
}

/**
 * A color in hexadecimal notation, seen through. Anything else comes back as is.
 */
function getColorWithOpacity(color: string, opacity: number): string {
  const result = hexadecimalToRGBArray(color);
  return result === undefined
    ? color
    : `rgba(${result[0]}, ${result[1]}, ${result[2]}, ${opacity})`;
}

/**
 * Returns a background color with opacity style
 */
function getBackgroundColorWithOpacityStyle(
  backgroundColor: string,
  opacity: number,
): ViewStyle {
  return hexadecimalToRGBArray(backgroundColor) === undefined
    ? {}
    : {backgroundColor: getColorWithOpacity(backgroundColor, opacity)};
}

function getWidthAndHeightStyle(
  width: DimensionValue,
  height?: DimensionValue,
): ViewStyle & ImageStyle {
  return {
    width,
    height: height ?? width,
  };
}

/**
 * Position + size for a color-picker thumb (combined with the static
 * `styles.colorPickerThumb` ring and a background-color style). Kept here
 * because `left`/`top` update on every drag frame.
 */
function getColorPickerThumbStyle(
  left: number,
  top: number,
  size: number,
): ViewStyle {
  return {
    left,
    top,
    width: size,
    height: size,
    borderRadius: size / 2,
  };
}

type MarginPaddingValue = ViewStyle[
  'marginTop' | 'marginBottom' | 'paddingTop' | 'paddingBottom'];

/**
 * Combine margin/padding with safe area inset
 *
 * @param modalContainerValue - margin or padding value
 * @param safeAreaValue - safe area inset
 * @param shouldAddSafeAreaValue - indicator whether safe area inset should be applied
 */
function getCombinedSpacing(
  modalContainerValue: MarginPaddingValue,
  safeAreaValue: number,
  shouldAddSafeAreaValue: boolean,
): MarginPaddingValue {
  // modalContainerValue can only be added to safe area inset if it's a number, otherwise it's returned as is
  if (typeof modalContainerValue === 'number') {
    return modalContainerValue + (shouldAddSafeAreaValue ? safeAreaValue : 0);
  }

  if (!modalContainerValue) {
    return shouldAddSafeAreaValue ? safeAreaValue : 0;
  }

  return modalContainerValue;
}

type ModalPaddingStylesParams = {
  shouldAddBottomSafeAreaMargin: boolean;
  shouldAddTopSafeAreaMargin: boolean;
  shouldAddBottomSafeAreaPadding: boolean;
  shouldAddTopSafeAreaPadding: boolean;
  safeAreaPaddingTop: number;
  safeAreaPaddingBottom: number;
  safeAreaPaddingLeft: number;
  safeAreaPaddingRight: number;
  modalContainerStyleMarginTop: DimensionValue | undefined;
  modalContainerStyleMarginBottom: DimensionValue | undefined;
  modalContainerStylePaddingTop: DimensionValue | undefined;
  modalContainerStylePaddingBottom: DimensionValue | undefined;
  insets: EdgeInsets;
};

function getModalPaddingStyles({
  shouldAddBottomSafeAreaMargin,
  shouldAddTopSafeAreaMargin,
  shouldAddBottomSafeAreaPadding,
  shouldAddTopSafeAreaPadding,
  safeAreaPaddingTop,
  safeAreaPaddingBottom,
  safeAreaPaddingLeft,
  safeAreaPaddingRight,
  modalContainerStyleMarginTop,
  modalContainerStyleMarginBottom,
  modalContainerStylePaddingTop,
  modalContainerStylePaddingBottom,
  insets,
}: ModalPaddingStylesParams): ViewStyle {
  // use fallback value for safeAreaPaddingBottom to keep padding bottom consistent with padding top.
  // More info: issue #17376
  const safeAreaPaddingBottomWithFallback =
    insets.bottom === 0 && typeof modalContainerStylePaddingTop === 'number'
      ? (modalContainerStylePaddingTop ?? 0)
      : safeAreaPaddingBottom;
  return {
    marginTop: getCombinedSpacing(
      modalContainerStyleMarginTop,
      safeAreaPaddingTop,
      shouldAddTopSafeAreaMargin,
    ),
    marginBottom: getCombinedSpacing(
      modalContainerStyleMarginBottom,
      safeAreaPaddingBottomWithFallback,
      shouldAddBottomSafeAreaMargin,
    ),
    paddingTop: getCombinedSpacing(
      modalContainerStylePaddingTop,
      safeAreaPaddingTop,
      shouldAddTopSafeAreaPadding,
    ),
    paddingBottom: getCombinedSpacing(
      modalContainerStylePaddingBottom,
      safeAreaPaddingBottomWithFallback,
      shouldAddBottomSafeAreaPadding,
    ),
    paddingLeft: safeAreaPaddingLeft ?? 0,
    paddingRight: safeAreaPaddingRight ?? 0,
  };
}

function getIconWidthAndHeightStyle(
  small: boolean,
  medium: boolean,
  large: boolean,
  width: number,
  height: number,
  hasText?: boolean,
): Pick<ImageSVGProps, 'width' | 'height'> {
  switch (true) {
    case small:
      return {
        width: hasText ? variables.iconSizeExtraSmall : variables.iconSizeSmall,
        height: hasText
          ? variables.iconSizeExtraSmall
          : variables?.iconSizeSmall,
      };
    case medium:
      return {
        width: hasText ? variables.iconSizeSmall : variables.iconSizeNormal,
        height: hasText ? variables.iconSizeSmall : variables.iconSizeNormal,
      };
    case large:
      return {
        width: hasText ? variables.iconSizeNormal : variables.iconSizeLarge,
        height: hasText ? variables.iconSizeNormal : variables.iconSizeLarge,
      };
    default: {
      return {width, height};
    }
  }
}

function getButtonStyleWithIcon(
  styles: ThemeStyles,
  small: boolean,
  medium: boolean,
  large: boolean,
  hasIcon?: boolean,
  hasText?: boolean,
  shouldShowRightIcon?: boolean,
): ViewStyle | undefined {
  const useDefaultButtonStyles =
    !!(hasIcon && shouldShowRightIcon) || !!(!hasIcon && !shouldShowRightIcon);
  switch (true) {
    case small: {
      const verticalStyle = hasIcon ? styles.pl2 : styles.pr2;
      return useDefaultButtonStyles
        ? styles.buttonSmall
        : {...styles.buttonSmall, ...(hasText ? verticalStyle : styles.ph0)};
    }
    case medium: {
      const verticalStyle = hasIcon ? styles.pl3 : styles.pr3;
      return useDefaultButtonStyles
        ? styles.buttonMedium
        : {...styles.buttonMedium, ...(hasText ? verticalStyle : styles.ph0)};
    }
    case large: {
      const verticalStyle = hasIcon ? styles.pl4 : styles.pr4;
      return useDefaultButtonStyles
        ? styles.buttonLarge
        : {...styles.buttonLarge, ...(hasText ? verticalStyle : styles.ph0)};
    }
    default: {
      if (hasIcon && !hasText) {
        return {...styles.buttonMedium, ...styles.ph0};
      }

      return undefined;
    }
  }
}

/**
 * Parse styleParam and return Styles array
 */
function parseStyleAsArray<T extends AllStyles>(styleParam: T | T[]): T[] {
  return Array.isArray(styleParam) ? styleParam : [styleParam];
}

/**
 * Parse style function and return Styles object
 */
function parseStyleFromFunction(
  style: ParsableStyle,
  state: PressableStateCallbackType,
): StyleProp<ViewStyle> {
  return typeof style === 'function' ? style(state) : style;
}

/**
 * Receives any number of object or array style objects and returns them all as an array
 */
function combineStyles<T extends AllStyles>(...allStyles: Array<T | T[]>): T[] {
  let finalStyles: T[] = [];
  allStyles.forEach(style => {
    finalStyles = finalStyles.concat(parseStyleAsArray(style));
  });
  return finalStyles;
}

/**
 * Get variable padding-bottom as style
 */
function getPaddingBottom(paddingBottom: number): ViewStyle {
  return {
    paddingBottom,
  };
}

/**
 * Get variable padding-left as style
 */
function getPaddingLeft(paddingLeft: number): ViewStyle {
  return {
    paddingLeft,
  };
}

/**
 * Get variable padding-right as style
 */
function getPaddingRight(paddingRight: number): ViewStyle {
  return {
    paddingRight,
  };
}

/**
 * Get variable padding-top as style
 */
function getPaddingTop(paddingTop: number): ViewStyle {
  return {
    paddingTop,
  };
}

/**
 * Get variable margin-bottom as style
 */
function getMarginBottom(marginBottom: number): ViewStyle {
  return {
    marginBottom,
  };
}

/**
 * Get variable margin-top as style
 */
function getMarginTop(marginTop: number): ViewStyle {
  return {
    marginTop,
  };
}

/**
 * Get the distance from the top as style
 */
function getTop(top: number): ViewStyle {
  return {
    top,
  };
}

/**
 * Get the distance from the left as style
 */
function getLeft(left: DimensionValue): Pick<ViewStyle, 'left'> {
  return {
    left,
  };
}

/**
 * Get the distance from the bottom as style
 */
function getBottom(bottom: number): ViewStyle {
  return {
    bottom,
  };
}

/**
 * Returns a style that puts an element at a place in its parent. Without a
 * height it is as high as its content.
 */
function getAbsolutePositionStyle(
  left: number,
  top: number,
  width: number,
  height?: number,
): ViewStyle {
  return {
    position: 'absolute',
    left,
    top,
    width,
    height,
  };
}

/**
 * Returns a style that makes a circle of an element
 */
function getCircleStyle(size: number): ViewStyle {
  return {
    width: size,
    height: size,
    borderRadius: size / 2,
  };
}

/**
 * Returns a style with the specified place in the order of layers
 */
function getZIndexStyle(zIndex: number): ViewStyle {
  return {
    zIndex,
  };
}

/**
 * Returns a style for one of several elements in a row that overlap. The first
 * lies on top, and each of the others is tucked under the one before it.
 */
function getOverlappingItemStyle(
  index: number,
  count: number,
  overlap: number,
): ViewStyle {
  return {
    marginLeft: index === 0 ? 0 : -overlap,
    zIndex: count - index,
  };
}

/**
 * Returns a style with the specified width to height ratio
 */
function getAspectRatioStyle(aspectRatio: number): ViewStyle {
  return {
    aspectRatio,
  };
}

/**
 * Returns a style with the specified opacity, which may be animated
 */
function getOpacityStyle<T extends number | Animated.Value>(
  opacity: T,
): {opacity: T} {
  return {opacity};
}

/**
 * Returns a style with the specified scale, which may be animated
 */
function getTransformScaleStyle<T extends number | Animated.Value>(
  scale: T,
): {transform: [{scale: T}]} {
  return {transform: [{scale}]};
}

/**
 * Get height as style
 */
function getHeight(height: number): ViewStyle {
  return {
    height,
  };
}

/**
 * Get minimum height as style
 */
function getMinimumHeight(minHeight: number): ViewStyle {
  return {
    minHeight,
  };
}

/**
 * Get minimum width as style
 */
function getMinimumWidth(minWidth: number): ViewStyle {
  return {
    minWidth,
  };
}

/**
 * Get maximum height as style
 */
function getMaximumHeight(maxHeight: number): ViewStyle {
  return {
    maxHeight,
  };
}

/**
 * Get maximum width as style
 */
function getMaximumWidth(maxWidth: number): ViewStyle {
  return {
    maxWidth,
  };
}

/** * Return a style for a displayable QR code */
function getQrCodeSizeStyle(
  isSmallScreenWidth: boolean,
  windowWidth: number,
  windowHeight: number,
): ImageStyle {
  const baseSize =
    Math.min(windowWidth, windowHeight) * variables.qrCodeScreenSizePercentage;
  const size = isSmallScreenWidth
    ? baseSize
    : Math.min(baseSize, variables.qrCodeMinSizeLargeScreen);
  return {
    width: size,
    height: size,
  };
}

type AvatarBorderStyleParams = {
  theme: ThemeColors;
  isHovered: boolean;
  isPressed: boolean;
  isInReportAction: boolean;
  shouldUseCardBackground: boolean;
};

function getHorizontalStackedAvatarBorderStyle({
  theme,
  isHovered,
  isPressed,
  isInReportAction = false,
  shouldUseCardBackground = false,
}: AvatarBorderStyleParams): ViewStyle {
  let borderColor = shouldUseCardBackground ? theme.cardBG : theme.appBG;

  if (isHovered) {
    borderColor = isInReportAction ? theme.hoverComponentBG : theme.border;
  }

  if (isPressed) {
    borderColor = isInReportAction
      ? theme.hoverComponentBG
      : theme.buttonPressedBG;
  }

  return {borderColor};
}

/**
 * Get computed avatar styles based on position and border size
 */
function getHorizontalStackedAvatarStyle(
  index: number,
  overlapSize: number,
): ViewStyle {
  return {
    marginLeft: index > 0 ? -overlapSize : 0,
    zIndex: index + 2,
  };
}

/**
 * Get computed avatar styles of '+1' overlay based on size
 */
function getHorizontalStackedOverlayAvatarStyle(
  oneAvatarSize: AvatarSize,
  oneAvatarBorderWidth: number,
): ViewStyle {
  return {
    borderWidth: oneAvatarBorderWidth,
    borderRadius: oneAvatarSize.width,
    marginLeft: -(oneAvatarSize.width + oneAvatarBorderWidth * 2),
    zIndex: 6,
    borderStyle: 'solid',
  };
}

/**
 * Returns fontSize style
 */
function getFontSizeStyle(fontSize: number): TextStyle {
  return {
    fontSize,
  };
}

/**
 * Returns lineHeight style
 */
function getLineHeightStyle(lineHeight: number): TextStyle {
  return {
    lineHeight,
  };
}

/**
 * Returns a style object with a rotation transformation applied based on the provided direction prop.
 *
 * @param direction - The direction of the rotation (CONST.DIRECTION.LEFT or CONST.DIRECTION.RIGHT).
 */
function getDirectionStyle(
  direction: ValueOf<typeof CONST.DIRECTION>,
): ViewStyle {
  if (direction === CONST.DIRECTION.LEFT) {
    return {transform: [{rotate: '180deg'}]};
  }

  return {};
}

/**
 * Returns the text container styles for menu items depending on if the menu item container a small avatar
 */
function getMenuItemTextContainerStyle(
  isSmallAvatarSubscriptMenu: boolean,
): ViewStyle {
  return {
    minHeight: isSmallAvatarSubscriptMenu
      ? variables.avatarSizeSubscript
      : variables.componentSizeNormal,
  };
}

/**
 * Returns color style
 */
function getColorStyle(color: string): TextColorStyle {
  return {color};
}

/**
 * Returns the checkbox pressable style
 */
function getCheckboxPressableStyle(borderRadius = 6): ViewStyle {
  return {
    padding: 2,
    justifyContent: 'center',
    alignItems: 'center',
    // eslint-disable-next-line object-shorthand
    borderRadius: borderRadius,
  };
}

const staticStyleUtils = {
  combineStyles,
  getAvatarBorderRadius,
  getAvatarBorderStyle,
  getAvatarBorderWidth,
  getAvatarExtraFontSizeStyle,
  getAvatarSize,
  getAvatarWidthStyle,
  getBackgroundAndBorderStyle,
  getBackgroundColorStyle,
  getBackgroundColorWithOpacityStyle,
  getColorWithOpacity,
  getPaddingBottom,
  getPaddingLeft,
  getPaddingRight,
  getPaddingTop,
  getMarginBottom,
  getMarginTop,
  getTop,
  getBottom,
  getLeft,
  getZIndexStyle,
  getAbsolutePositionStyle,
  getOverlappingItemStyle,
  getAspectRatioStyle,
  getCircleStyle,
  getOpacityStyle,
  getTransformScaleStyle,
  getQrCodeSizeStyle,
  getHeight,
  getMinimumHeight,
  getMinimumWidth,
  getMaximumHeight,
  getMaximumWidth,
  getHorizontalStackedAvatarBorderStyle,
  getHorizontalStackedAvatarStyle,
  getHorizontalStackedOverlayAvatarStyle,
  getBackgroundColorAndFill,
  getBorderColorStyle,
  getCheckboxPressableStyle,
  getColorStyle,
  getDirectionStyle,
  getFontSizeStyle,
  getLineHeightStyle,
  getMenuItemTextContainerStyle,
  getModalPaddingStyles,
  getSafeAreaPadding,
  getSignUpSafeAreaPadding,
  getSignUpLogoWidthStyle,
  getTextColorStyle,
  getColorPickerThumbStyle,
  getWidthAndHeightStyle,
  getWidthStyle,
  parseStyleFromFunction,
  getNavigationModalCardStyle,
  getCardStyles,
  getIconWidthAndHeightStyle,
  getButtonStyleWithIcon,
};

// How far a calendar tile's fill is pulled toward the text color for its 1px
// edge. 0.14 is invisible on a saturated swatch and just enough to outline a
// tile whose fill matches the ground (pale swatches on light, blackout on
// dark).
const CALENDAR_TILE_EDGE_MIX = 0.14;

// How much of the palette green an alcohol-free tile carries over the app
// background. 0.35 is clearly the palette hue while staying a ground the
// solid session tiles sit on; higher and a run of sober days reads as a block.
const CALENDAR_AF_TINT = 0.35;

/**
 * The opaque fill of a calendar day tile, or null for an unmarked (future /
 * out-of-range) day. Alcohol-free days take a flat 35% tint of their palette
 * green over the app background rather than the full swatch.
 */
function getSessionsCalendarTileFill(
  marking: SessionsCalendarMarking | undefined,
  theme: ThemeColors,
): string | null {
  if (!marking?.color) {
    return null;
  }
  return marking.isAlcoholFree
    ? mixHex(theme.appBG, marking.color, CALENDAR_AF_TINT)
    : marking.color;
}

const createStyleUtils = (theme: ThemeColors, styles: ThemeStyles) => ({
  ...staticStyleUtils,
  ...createModalStyleUtils({theme, styles}),
  ...createTooltipStyleUtils({theme, styles}),

  /**
   * Returns auto grow height text input style
   */
  getAutoGrowHeightInputStyle: (
    textInputHeight: number,
    maxHeight: number,
  ): ViewStyle => {
    if (textInputHeight > maxHeight) {
      return {
        ...styles.pr0,
        ...styles.overflowAuto,
      };
    }

    return {
      ...styles.pr0,
      ...styles.overflowHidden,
      // maxHeight is not of the input only but the of the whole input container
      // which also includes the top padding and bottom border
      height:
        maxHeight -
        styles.textInputMultilineContainer.paddingTop -
        styles.textInputContainer.borderBottomWidth,
    };
  },

  /**
   * Return the style from an avatar size constant
   */
  getAvatarStyle: (size: AvatarSizeName): AvatarStyle => {
    const avatarSize = getAvatarSize(size);
    return {
      height: avatarSize,
      width: avatarSize,
      borderRadius: avatarSize,
      backgroundColor: theme.offline,
    };
  },

  /**
   * Generate a style for the background color of the Badge
   */
  getBadgeColorStyle: (
    isSuccess: boolean,
    isError: boolean,
    isPressed = false,
    isAdHoc = false,
  ): ViewStyle => {
    if (isSuccess) {
      if (isAdHoc) {
        return isPressed
          ? styles.badgeAdHocSuccessPressed
          : styles.badgeAdHocSuccess;
      }
      return isPressed ? styles.badgeSuccessPressed : styles.badgeSuccess;
    }
    if (isError) {
      return isPressed ? styles.badgeDangerPressed : styles.badgeDanger;
    }
    return {};
  },

  // /**
  //  * Returns the style for the sessions calendar main component
  //  */
  getSessionsCalendarStyle(): RNCalendarsTheme {
    // `react-native-calendars` resolves the overrides via the flat dot-keys
    // `theme['stylesheet.calendar.main']` and `theme['stylesheet.calendar.header']`
    // at runtime (see node_modules/react-native-calendars/src/calendar/style.js
    // and header/style.js). The exported `Theme` type declares them as a nested
    // `stylesheet.calendar.main` property, which doesn't match the runtime
    // lookup. Using the flat keys works and matches the library's own README
    // examples. Cast through `unknown` so TS doesn't reject the extra keys.
    // Property names are literal dot-keys required by the library's runtime
    // (`theme['stylesheet.calendar.main']`), so the naming-convention rule
    // doesn't apply here.
    /* eslint-disable @typescript-eslint/naming-convention */
    const stylesheetOverrides = {
      // Horizontal inset is applied by the host screen (HomeScreen wraps the
      // calendar in `styles.ph4`), not by the calendar itself, so every
      // section of the home screen shares one source-of-truth for screen-edge
      // padding. The fullscreen variant follows the same convention (see
      // `SessionsCalendarScreen`), so the small→fullscreen transition still
      // overlays pixel-perfectly.
      'stylesheet.calendar.main': {
        container: {
          paddingLeft: 0,
          paddingRight: 0,
          backgroundColor: theme.componentBG,
        },
        week: {
          marginVertical: 6,
          flexDirection: 'row',
          justifyContent: 'space-around',
        },
      },
      'stylesheet.calendar.header': {
        // The library's edge arrows are hidden and the custom `renderHeader`
        // carries its own nav buttons, so its container must span the full
        // row (the lib's default is a shrink-wrapped `space-between` slot with
        // 10px side padding).
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: 0,
          paddingRight: 0,
          marginTop: 6,
        },
        headerContainer: {
          flex: 1,
          flexDirection: 'row',
        },
        // Day-name row inside the library header; it must match the week row's
        // column distribution so day names line up with the tile columns.
        week: {
          marginTop: 7,
          flexDirection: 'row',
          justifyContent: 'space-around',
        },
        // Matches the fullscreen `sessionsCalendarDayNameText` strip.
        dayHeader: {
          flex: 1,
          marginTop: 2,
          marginBottom: 7,
          textAlign: 'center',
          fontSize: variables.fontSizeSmall,
          ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
          textTransform: 'uppercase',
          letterSpacing: 0.6,
          color: theme.textSupporting,
        },
      },
    };
    /* eslint-enable @typescript-eslint/naming-convention */

    return {
      backgroundColor: theme.componentBG,
      calendarBackground: theme.componentBG,
      textSectionTitleColor: theme.textSupporting,

      // Customize month text
      monthTextColor: theme.text,
      textMonthFontWeight:
        FontUtils.fontFamily.platform.EXP_NEUE_BOLD.fontWeight,
      textMonthFontSize: variables.fontSizeLarge,
      textMonthFontFamily:
        FontUtils.fontFamily.platform.EXP_NEUE_BOLD.fontFamily,

      // Customize arrow colors
      arrowColor: theme.icon,

      // Customize day text
      dayTextColor: theme.text,
      todayTextColor: theme.link,

      // Customize day header text
      textDayHeaderFontSize: variables.fontSizeSmall,
      textDayHeaderFontWeight:
        FontUtils.fontFamily.platform.EXP_NEUE_BOLD.fontWeight,
      textDayHeaderFontFamily:
        FontUtils.fontFamily.platform.EXP_NEUE_BOLD.fontFamily,

      ...(stylesheetOverrides as unknown as RNCalendarsTheme),
    };
  },

  /**
   * Returns the outer cell style for a sessions-calendar day.
   *
   * A session day is a solid tile in its swatch. An alcohol-free day (see
   * `SessionsCalendarMarking.isAlcoholFree`) is a flat 35% tint of the
   * palette green: clearly the palette hue, but a ground the solid session
   * tiles still stand out from. Days without a marking (future / outside the loaded
   * data range) render as a transparent shell so they read as "no data"
   * rather than "rest day". Off-month cells dim to ~35%.
   *
   * Every filled tile carries a 1px edge in the text color at low opacity
   * (`CALENDAR_TILE_EDGE_MIX`): invisible on a saturated fill, and exactly
   * what keeps a pale tile on the light ground or a blackout tile on the dark
   * ground from dissolving into it. Unfilled cells keep the same 1px border
   * (transparent) so the corner label sits at the same spot on every day.
   */
  getSessionsCalendarDayCellStyle: (
    marking: SessionsCalendarMarking | undefined,
    isDimmed: boolean,
  ): ViewStyle => {
    const fill = getSessionsCalendarTileFill(marking, theme);
    return {
      width: variables.sessionsCalendarDaySize,
      height: variables.sessionsCalendarDaySize,
      borderRadius: variables.sessionsCalendarTileRadius,
      borderWidth: 1,
      borderColor: fill
        ? mixHex(fill, theme.text, CALENDAR_TILE_EDGE_MIX)
        : 'transparent',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: fill ?? 'transparent',
      opacity: isDimmed ? 0.35 : 1,
    };
  },

  /**
   * Returns the corner day-number label style.
   *
   * Always positioned absolute top-left, including on alcohol-free days: the
   * empty center is what signals AF, not a re-centered day number. On an
   * alcohol-free tile and on an unmarked cell the label uses the muted theme
   * text color; on a session tile it inverts against the swatch like the
   * unit count does.
   */
  getSessionsCalendarDayLabelStyle: (
    marking: SessionsCalendarMarking | undefined,
    isDimmed: boolean,
  ): TextStyle => {
    const markingColor = marking?.color;
    let textColor: Color;
    if (!markingColor || marking?.isAlcoholFree) {
      textColor = theme.textSupporting;
    } else if (isDimmed) {
      textColor = theme.textMutedReversed;
    } else if (isLightHex(markingColor)) {
      textColor = theme.textDark;
    } else {
      textColor = theme.textLight;
    }
    return {
      position: 'absolute',
      top: 4,
      left: 6,
      fontSize: variables.sessionsCalendarDayLabelFontSize,
      fontWeight: '600',
      lineHeight: variables.sessionsCalendarDayLabelLineHeight,
      color: textColor,
    };
  },

  /** Returns the centered hero units-number style. */
  getSessionsCalendarDayUnitsTextStyle: (
    marking: MarkingProps | undefined,
  ): TextStyle => {
    const isLightColor = !!marking?.color && isLightHex(marking.color);
    const textColor = isLightColor ? theme.textDark : theme.textLight;
    return {
      fontSize: variables.fontSizeNormal,
      fontWeight: '700',
      textAlign: 'center',
      color: textColor,
    };
  },

  /**
   * Generate a style for the background color of the button, based on its current state.
   *
   * @param buttonState - One of {'default', 'hovered', 'pressed'}
   * @param isMenuItem - whether this button is apart of a list
   */
  getButtonBackgroundColorStyle: (
    buttonState: ButtonStateName = CONST.BUTTON_STATES.DEFAULT,
    isMenuItem = false,
  ): ViewStyle => {
    switch (buttonState) {
      case CONST.BUTTON_STATES.PRESSED:
        return {backgroundColor: theme.buttonPressedBG};
      case CONST.BUTTON_STATES.ACTIVE:
        return isMenuItem
          ? {backgroundColor: theme.border}
          : {backgroundColor: theme.buttonHoveredBG};
      case CONST.BUTTON_STATES.DISABLED:
      case CONST.BUTTON_STATES.DEFAULT:
      default:
        return {};
    }
  },

  /**
   * Returns the checkbox container style
   */
  getCheckboxContainerStyle: (size: number, borderRadius = 4): ViewStyle => ({
    backgroundColor: theme.componentBG,
    height: size,
    width: size,
    borderColor: theme.borderLighter,
    borderWidth: 2,
    justifyContent: 'center',
    alignItems: 'center',
    // eslint-disable-next-line object-shorthand
    borderRadius: borderRadius,
  }),

  /**
   * Get the styles of the text next to dot indicators
   */
  getDotIndicatorTextStyles: (isErrorText = true): TextStyle =>
    isErrorText
      ? {...styles.offlineFeedback.text, color: styles.formError.color}
      : {...styles.offlineFeedback.text},

  getErrorScreenContainerStyle: (safeAreaPaddingBottom = 0): ViewStyle => ({
    backgroundColor: theme.componentBG,
    paddingBottom: 40 + safeAreaPaddingBottom,
  }),

  /**
   * Generate fill color of an icon based on its state.
   *
   * @param buttonState - One of {'default', 'hovered', 'pressed'}
   * @param isMenuIcon - whether this icon is apart of a list
   * @param isPane - whether this icon is in a pane, e.g. Account or Workspace Settings
   */
  getIconFillColor: (
    buttonState: ButtonStateName = CONST.BUTTON_STATES.DEFAULT,
    isMenuIcon = false,
    isPane = false,
  ): string => {
    switch (buttonState) {
      case CONST.BUTTON_STATES.ACTIVE:
      case CONST.BUTTON_STATES.PRESSED:
        if (isPane) {
          return theme.iconMenu;
        }
        return theme.iconHovered;
      case CONST.BUTTON_STATES.COMPLETE:
        return theme.iconSuccessFill;
      case CONST.BUTTON_STATES.DEFAULT:
      case CONST.BUTTON_STATES.DISABLED:
      default:
        if (isMenuIcon && !isPane) {
          return theme.iconMenu;
        }
        return theme.icon;
    }
  },

  /**
   * Determines the theme color for a modal based on the app's background color,
   * the modal's backdrop, and the backdrop's opacity.
   *
   * @param bgColor - theme background color
   * @returns The theme color as an RGB value.
   */
  getThemeBackgroundColor: (bgColor: string): string => {
    const backdropOpacity = variables.overlayOpacity;

    const [backgroundRed, backgroundGreen, backgroundBlue] =
      extractValuesFromRGB(bgColor) ?? hexadecimalToRGBArray(bgColor) ?? [];
    const [backdropRed, backdropGreen, backdropBlue] =
      hexadecimalToRGBArray(theme.overlay) ?? [];
    const normalizedBackdropRGB = convertRGBToUnitValues(
      backdropRed,
      backdropGreen,
      backdropBlue,
    );
    const normalizedBackgroundRGB = convertRGBToUnitValues(
      backgroundRed,
      backgroundGreen,
      backgroundBlue,
    );
    const [red, green, blue] = convertRGBAToRGB(
      normalizedBackdropRGB,
      normalizedBackgroundRGB,
      backdropOpacity,
    );
    const themeRGB = convertUnitValuesToRGB(red, green, blue);

    return `rgb(${themeRGB.join(', ')})`;
  },

  /**
   * Returns container styles for showing the icons in MultipleAvatars/SubscriptAvatar
   */
  getContainerStyles: (size: string, isInReportAction = false): ViewStyle[] => {
    let containerStyles: ViewStyle[];

    switch (size) {
      case CONST.AVATAR_SIZE.SMALL:
        containerStyles = [styles.avatarSmall, styles.mr2];
        break;
      case CONST.AVATAR_SIZE.SMALLER:
        containerStyles = [styles.avatarSmaller, styles.mr2];
        break;
      case CONST.AVATAR_SIZE.MEDIUM:
        containerStyles = [styles.avatarMedium, styles.mr3];
        break;
      case CONST.AVATAR_SIZE.LARGE:
        containerStyles = [styles.avatarLarge, styles.mb2, styles.mr2];
        break;
      default:
        containerStyles = [
          styles.avatarNormal,
          isInReportAction ? styles.mr0 : styles.mr3,
        ];
    }

    return containerStyles;
  },

  /**
   * Card row with a colored 4px left strip and a matching ~12% tinted
   * background. Pass `null` for an inactive/unhighlighted state: strip and
   * background both become transparent so the row keeps its layout but reads
   * as inert. Used for selection highlights (e.g. palette picker) and
   * categorical color-coding (e.g. day overview session rows).
   *
   * The caller composes layout (flex, padding, margin) around this.
   */
  getColorAccentRowStyle: (color: string | null): ViewStyle => {
    const derived = color
      ? (getDerivedSwatchBorderColor(color, theme.appBG) ?? 'transparent')
      : 'transparent';
    return {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: derived,
      borderLeftWidth: 4,
      borderLeftColor: derived,
      backgroundColor: color ? `${color}1F` : 'transparent',
    };
  },

  /**
   * 1px border whose color is the swatch shifted 25% toward black/white
   * relative to the app background. Pass `null` for a transparent border
   * (preserves layout). Use anywhere a palette-colored surface needs a
   * tonally consistent, theme-aware edge.
   */
  getDerivedSwatchBorderStyle: (color: string | null): ViewStyle => {
    if (!color) {
      return {borderWidth: 1, borderColor: 'transparent'};
    }
    const derived = getDerivedSwatchBorderColor(color, theme.appBG);
    return {borderWidth: 1, borderColor: derived ?? 'transparent'};
  },

  /**
   * When adding a new prefix character, adjust this method to add expected character width.
   * This is because character width isn't known before it's rendered to the screen, and once it's rendered,
   * it's too late to calculate it's width because the change in padding would cause a visible jump.
   * Some characters are wider than the others when rendered, e.g. '@' vs '#'. Chosen font-family and font-size
   * also have an impact on the width of the character, but as long as there's only one font-family and one font-size,
   * this method will produce reliable results.
   */
  getCharacterPadding: (prefix: string): number => {
    let padding = 0;
    prefix.split('').forEach(char => {
      if (char.match(/[a-z]/i) && char === char.toUpperCase()) {
        padding += 11;
      } else {
        padding += 8;
      }
    });

    return padding;
  },
});

type StyleUtilsType = ReturnType<typeof createStyleUtils>;

const DefaultStyleUtils = createStyleUtils(defaultTheme, defaultStyles);

export default createStyleUtils;
export {DefaultStyleUtils};
export type {StyleUtilsType, AvatarSizeName};
