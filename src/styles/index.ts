/* eslint-disable @typescript-eslint/naming-convention */
import type {ValueOf} from 'type-fest';
import lodashClamp from 'lodash/clamp';
import {Platform} from 'react-native';
import type {
  AnimatableNumericValue,
  Animated,
  ImageStyle,
  TextStyle,
  ViewStyle,
} from 'react-native';
import type {PickerStyle} from 'react-native-picker-select';
import type {CustomAnimation} from 'react-native-animatable';
import type {
  MixedStyleDeclaration,
  MixedStyleRecord,
} from 'react-native-render-html';
import * as Browser from '@libs/Browser';
import CONST from '@src/CONST';
import type {CalendarColors} from '@components/SessionsCalendar/types';
import {defaultTheme} from './theme';
import type {ThemeColors} from './theme/types';
// import addOutlineWidth from './utils/addOutlineWidth';
import borders from './utils/borders';
import codeStyles from './utils/codeStyles';
import cursor from './utils/cursor';
import display from './utils/display';
import editedLabelStyles from './utils/editedLabelStyles';
import flex from './utils/flex';
import FontUtils from './utils/FontUtils';
import getPopOverVerticalOffset from './utils/getPopOverVerticalOffset';
// import objectFit from './utils/objectFit';
// import optionAlternateTextPlatformStyles from './utils/optionAlternateTextPlatformStyles';
import overflow from './utils/overflow';
import pointerEventsAuto from './utils/pointerEventsAuto';
import pointerEventsBoxNone from './utils/pointerEventsBoxNone';
import hiddenKeepingGestures from './utils/hiddenKeepingGestures';
import pointerEventsNone from './utils/pointerEventsNone';
import positioning from './utils/positioning';
import sizing from './utils/sizing';
import spacing from './utils/spacing';
import addOutlineWidth from './utils/addOutlineWidth';
// import textDecorationLine from './utils/textDecorationLine';
// import textUnderline from './utils/textUnderline';
import userSelect from './utils/userSelect';
import visibility from './utils/visibility';
import whiteSpace from './utils/whiteSpace';
import wordBreak from './utils/wordBreak';
import writingDirection from './utils/writingDirection';
import variables from './variables';

type ColorScheme = ValueOf<typeof CONST.COLOR_SCHEME>;
type StatusBarStyle = ValueOf<typeof CONST.STATUS_BAR_STYLE>;

type AnchorDimensions = {
  width: number;
  height: number;
};

type AnchorPosition = {
  horizontal: number;
  vertical: number;
};

type WebViewStyle = {
  tagStyles: MixedStyleRecord;
  baseFontStyle: MixedStyleDeclaration;
};

type CustomPickerStyle = PickerStyle & {icon?: ViewStyle};

type OverlayStylesParams = {
  progress: Animated.AnimatedInterpolation<string | number>;
};

type Translation =
  | 'perspective'
  | 'rotate'
  | 'rotateX'
  | 'rotateY'
  | 'rotateZ'
  | 'scale'
  | 'scaleX'
  | 'scaleY'
  | 'translateX'
  | 'translateY'
  | 'skewX'
  | 'skewY'
  | 'matrix';

type OfflineFeedbackStyle = Record<
  | 'deleted'
  | 'pending'
  | 'default'
  | 'error'
  | 'container'
  | 'textContainer'
  | 'text'
  | 'errorDot',
  ViewStyle | TextStyle
>;

type Styles = Record<
  string,
  | ViewStyle
  | TextStyle
  | ImageStyle
  | WebViewStyle
  | OfflineFeedbackStyle
  | ((
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...args: any[]
    ) =>
      | ViewStyle
      | TextStyle
      | ImageStyle
      | AnchorPosition
      | CustomAnimation
      | CustomPickerStyle)
>;

// The hairline rim of the round floating button: the ink on its yellow, at
// 14%, so it keeps an edge where what's behind it is pale or amber.
const FLOATING_ACTION_BUTTON_RIM = 'inset 0 0 0 1px rgba(31, 35, 41, 0.14)';

// The bar of drinks under a session's number (docs/session-feed.md, 8.5)
const SESSION_SCALE_HEIGHT = 6;
const SESSION_SCALE_GAP = 2;

// touchCallout is an iOS safari only property that controls the display of the callout information when you touch and hold a target
const touchCalloutNone: Pick<ViewStyle, 'WebkitTouchCallout'> =
  Browser.isMobileSafari() ? {WebkitTouchCallout: 'none'} : {};
// to prevent vertical text offset in Safari for badges, new lineHeight values have been added
const lineHeightBadge: Pick<ViewStyle, 'lineHeight'> = Browser.isSafari()
  ? {lineHeight: variables.lineHeightXSmall}
  : {lineHeight: variables.lineHeightNormal};

// const picker = (theme: ThemeColors) =>
//   ({
//     backgroundColor: theme.transparent,
//     color: theme.text,
//     ...FontUtils.fontFamily.platform.EXP_NEUE,
//     fontSize: variables.fontSizeNormal,
//     lineHeight: variables.fontSizeNormalHeight,
//     paddingBottom: 8,
//     paddingTop: 23,
//     paddingLeft: 0,
//     paddingRight: 25,
//     height: variables.inputHeight,
//     borderWidth: 0,
//     textAlign: 'left',
//   }) satisfies TextStyle;

const link = (theme: ThemeColors) =>
  ({
    color: theme.link,
    textDecorationColor: theme.link,
    ...FontUtils.fontFamily.platform.EXP_NEUE,
  }) satisfies ViewStyle & MixedStyleDeclaration;

const baseCodeTagStyles = (theme: ThemeColors) =>
  ({
    borderWidth: 1,
    borderRadius: 5,
    borderColor: theme.border,
    backgroundColor: theme.textBackground,
  }) satisfies ViewStyle & MixedStyleDeclaration;

const headlineFont = {
  ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
  fontWeight: '700',
} satisfies TextStyle;

// const modalNavigatorContainer = (isSmallScreenWidth: boolean) =>
//   ({
//     position: 'absolute',
//     width: isSmallScreenWidth ? '100%' : variables.sideBarWidth,
//     height: '100%',
//   }) satisfies ViewStyle;

const webViewStyles = (theme: ThemeColors) =>
  ({
    // As of react-native-render-html v6, don't declare distinct styles for
    // custom renderers, the API for custom renderers has changed. Declare the
    // styles in the below "tagStyles" instead. If you need to reuse those
    // styles from the renderer, just pass the "style" prop to the underlying
    // component.
    tagStyles: {
      em: {
        ...FontUtils.fontFamily.platform.EXP_NEUE,
        fontStyle: 'italic',
      },

      del: {
        textDecorationLine: 'line-through',
        textDecorationStyle: 'solid',
      },

      strong: {
        ...FontUtils.fontFamily.platform.EXP_NEUE,
        fontWeight: 'bold',
      },

      a: link(theme),

      ul: {
        maxWidth: '100%',
      },

      ol: {
        maxWidth: '100%',
      },

      li: {
        flexShrink: 1,
      },

      blockquote: {
        borderLeftColor: theme.border,
        borderLeftWidth: 4,
        paddingLeft: 12,
        marginTop: 4,
        marginBottom: 4,

        // Overwrite default HTML margin for blockquotes
        marginLeft: 0,
      },

      pre: {
        ...baseCodeTagStyles(theme),
        paddingTop: 12,
        paddingBottom: 12,
        paddingRight: 8,
        paddingLeft: 8,
        ...FontUtils.fontFamily.platform.MONOSPACE,
        marginTop: 0,
        marginBottom: 0,
      },

      code: {
        ...baseCodeTagStyles(theme),
        ...(codeStyles.codeTextStyle as MixedStyleDeclaration),
        paddingLeft: 5,
        paddingRight: 5,
        ...FontUtils.fontFamily.platform.MONOSPACE,
        // Font size is determined by getCodeFontSize function in `StyleUtils.js`
      },

      img: {
        borderColor: theme.border,
        borderRadius: variables.componentBorderRadiusNormal,
        borderWidth: 1,
        ...touchCalloutNone,
      },

      video: {
        minWidth: CONST.VIDEO_PLAYER.MIN_WIDTH,
        minHeight: CONST.VIDEO_PLAYER.MIN_HEIGHT,
        borderRadius: variables.componentBorderRadiusNormal,
        overflow: 'hidden',
        backgroundColor: theme.highlightBG,
        ...touchCalloutNone,
      },

      p: {
        marginTop: 0,
        marginBottom: 0,
      },
      h1: {
        fontSize: variables.fontSizeLarge,
        marginBottom: 8,
      },
    },

    baseFontStyle: {
      color: theme.text,
      fontSize: variables.fontSizeNormal,
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      flex: 1,
      lineHeight: variables.fontSizeNormalHeight,
      ...writingDirection.ltr,
    },
  }) satisfies WebViewStyle;

const styles = (theme: ThemeColors) =>
  ({
    // Add all of our utility and helper styles
    ...spacing,
    ...borders,
    ...sizing,
    ...flex,
    ...display,
    ...overflow,
    ...positioning,
    ...wordBreak,
    ...whiteSpace,
    ...writingDirection,
    ...cursor,
    ...userSelect,
    // ...textUnderline,
    // ...objectFit,
    // ...textDecorationLine,
    editedLabelStyles,

    palettePreviewSwatch: {
      width: 40,
      height: 22,
      borderRadius: 6,
      marginRight: 8,
    },

    colorPaletteEditButton: {
      paddingHorizontal: 16,
    },

    paletteBandChip: {
      width: 44,
      height: 44,
      borderRadius: 22,
    },

    paletteBandChipSelected: {
      borderWidth: 3,
    },

    paletteWeekPreviewSurface: {
      backgroundColor: theme.appBG,
    },

    paletteWeekPreviewCard: {
      borderRadius: 12,
      borderWidth: 1,
    },

    colorPickerSwatch: {
      width: 48,
      height: 48,
      borderRadius: 10,
      marginRight: 12,
    },

    // Shared static ring/shadow for the picker thumbs; size and position come
    // from StyleUtils.getColorPickerThumbStyle, color from getBackgroundColorStyle.
    colorPickerThumb: {
      position: 'absolute',
      borderWidth: 3,
      borderColor: '#FFFFFF',
      shadowColor: '#000000',
      shadowOpacity: 0.35,
      shadowRadius: 2,
      shadowOffset: {width: 0, height: 1},
      elevation: 2,
    },

    generalSectionTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
    },

    plainSectionTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
    },

    accountSettingsSectionContainer: {
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
      ...spacing.mt0,
      ...spacing.mb0,
      ...spacing.pt0,
    },

    generalSettingsSectionContainer: {
      borderBottomWidth: 1,
      borderBottomColor: theme.border,
      ...spacing.pt4,
    },

    activeComponentBG: {
      backgroundColor: theme.activeComponentBG,
    },

    accountSettingsSectionTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
    },

    appColor: {
      color: theme.appColor,
    },

    appContent: {
      backgroundColor: theme.appBG,
      overflow: 'hidden',
    },

    autoGrowHeightInputContainer: (
      textInputHeight: number,
      minHeight: number,
      maxHeight: number,
    ) =>
      ({
        height: lodashClamp(textInputHeight, minHeight, maxHeight),
        minHeight,
      }) satisfies ViewStyle,

    autoGrowHeightHiddenInput: (maxWidth: number, maxHeight?: number) =>
      ({
        maxWidth,
        maxHeight: maxHeight && maxHeight + 1,
        overflow: 'hidden',
      }) satisfies TextStyle,

    badge: {
      backgroundColor: theme.border,
      borderRadius: 14,
      height: variables.iconSizeNormal,
      flexDirection: 'row',
      paddingHorizontal: 7,
      alignItems: 'center',
    },

    badgeSuccess: {
      backgroundColor: theme.success,
    },

    badgeSuccessPressed: {
      backgroundColor: theme.successHover,
    },

    badgeAdHocSuccess: {
      backgroundColor: theme.badgeAdHoc,
    },

    badgeAdHocSuccessPressed: {
      backgroundColor: theme.badgeAdHocHover,
    },

    badgeDanger: {
      backgroundColor: theme.danger,
    },

    badgeDangerPressed: {
      backgroundColor: theme.dangerPressed,
    },

    badgeBordered: {
      backgroundColor: theme.transparent,
      borderWidth: 1,
      borderRadius: variables.componentBorderRadiusSmall,
      borderColor: theme.border,
      paddingHorizontal: 12,
      minHeight: 28,
    },

    badgeText: {
      color: theme.text,
      fontSize: variables.fontSizeSmall,
      ...lineHeightBadge,
      ...whiteSpace.noWrap,
    },

    bgTransparent: {
      backgroundColor: 'transparent',
    },

    bgDark: {
      backgroundColor: theme.darkBG,
    },

    border: {
      borderWidth: 1,
      borderRadius: variables.componentBorderRadius,
      borderColor: theme.border,
    },

    borderColorTheme: {
      borderColor: theme.border,
    },

    borderColorFocus: {
      borderColor: theme.borderFocus,
    },

    borderColorDanger: {
      borderColor: theme.danger,
    },

    borderRadiusNormal: {
      borderRadius: variables.buttonBorderRadius,
    },

    borderRadiusTiny: {borderRadius: variables.borderRadiusTiny},

    borderRadiusSmall: {borderRadius: variables.componentBorderRadiusSmall},

    borderRadiusXLarge: {borderRadius: variables.componentBorderRadiusXLarge},

    borderTop: {
      borderTopWidth: variables.borderTopWidth,
      borderColor: theme.border,
    },

    borderTopRounded: {
      borderTopWidth: 1,
      borderColor: theme.border,
      borderTopLeftRadius: variables.componentBorderRadiusNormal,
      borderTopRightRadius: variables.componentBorderRadiusNormal,
    },

    borderBottomRounded: {
      borderBottomWidth: 1,
      borderColor: theme.border,
      borderBottomLeftRadius: variables.componentBorderRadiusNormal,
      borderBottomRightRadius: variables.componentBorderRadiusNormal,
    },

    borderBottom: {
      borderBottomWidth: 1,
      borderColor: theme.border,
    },

    borderNone: {
      borderWidth: 0,
      borderBottomWidth: 0,
    },

    borderRight: {
      borderRightWidth: 1,
      borderColor: theme.border,
    },

    borderLeft: {
      borderLeftWidth: 1,
      borderColor: theme.border,
    },

    bottomTabBarContainer: {
      flexDirection: 'row',
      height: variables.bottomTabHeight,
      borderTopWidth: 1,
      borderTopColor: theme.border,
      backgroundColor: theme.appBG,
      justifyContent: 'center',
      alignItems: 'center',
    },

    bottomTabBarBadge: {
      position: 'absolute',
      top: -4,
      right: -10,
    },

    bottomTabBarItem: {
      height: '100%',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
    },

    bottomTabButton: {
      justifyContent: 'center',
      alignItems: 'center',
      width: '100%',
    },

    bottomTabBarIcon: {
      height: variables.iconBottomBar,
      width: variables.iconBottomBar,
    },

    bottomTabBarCounter: {
      width: variables.bottomTabBarCounterSize,
      height: variables.bottomTabBarCounterSize,
      backgroundColor: '#4CAF50',
      borderRadius: variables.bottomTabBarCounterSize / 2,
      justifyContent: 'center',
      alignItems: 'center',
    },

    bottomTabBarLabel: (isSelected: boolean) =>
      ({
        ...FontUtils.fontFamily.platform.EXP_NEUE,
        fontSize: variables.fontSizeSmall,
        textAlign: 'center',
        lineHeight: 14,
        height: 16,
        ...spacing.mt1Half,
        color: isSelected ? theme.text : theme.textSupporting,
        fontWeight: isSelected
          ? FontUtils.fontWeight.bold
          : FontUtils.fontWeight.normal,
      }) satisfies TextStyle,

    boxShadowNone: {
      boxShadow: 'none',
    },

    button: {
      backgroundColor: theme.buttonDefaultBG,
      borderRadius: variables.buttonBorderRadius,
      minHeight: variables.componentSizeNormal,
      justifyContent: 'center',
      alignItems: 'center',
      ...spacing.ph3,
      ...spacing.pv0,
    },

    buttonContainer: {
      borderRadius: variables.buttonBorderRadius,
    },

    buttonText: {
      color: theme.text,
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeNormal,
      textAlign: 'center',
      flexShrink: 1,

      // It is needed to unset the Lineheight. We don't need it for buttons as button always contains single line of text.
      // It allows to vertically center the text.
      lineHeight: undefined,

      // Add 1px to the Button text to give optical vertical alignment.
      paddingBottom: 1,
    },

    buttonSmall: {
      borderRadius: variables.buttonBorderRadius,
      minHeight: variables.componentSizeSmall,
      minWidth: variables.componentSizeSmall,
      paddingHorizontal: 12,
      backgroundColor: theme.buttonDefaultBG,
    },

    buttonMedium: {
      borderRadius: variables.buttonBorderRadius,
      minHeight: variables.componentSizeNormal,
      minWidth: variables.componentSizeNormal,
      paddingHorizontal: 16,
      backgroundColor: theme.buttonDefaultBG,
    },

    buttonLarge: {
      borderRadius: variables.buttonBorderRadius,
      minHeight: variables.componentSizeLarge,
      minWidth: variables.componentSizeLarge,
      paddingHorizontal: 20,
      backgroundColor: theme.buttonDefaultBG,
    },

    buttonLargeSuccess: {
      borderRadius: variables.buttonBorderRadius,
      minHeight: variables.componentSizeLarge,
      minWidth: variables.componentSizeLarge,
      paddingHorizontal: 20,
      backgroundColor: theme.success,
    },

    buttonSmallText: {
      fontSize: variables.fontSizeSmall,
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      textAlign: 'center',
    },

    buttonMediumText: {
      fontSize: variables.fontSizeLabel,
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      textAlign: 'center',
    },

    buttonLargeText: {
      fontSize: variables.fontSizeNormal,
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      textAlign: 'center',
    },

    buttonDefaultBG: {
      backgroundColor: theme.buttonDefaultBG,
    },

    buttonHoveredBG: {
      backgroundColor: theme.buttonHoveredBG,
    },

    buttonDefaultHovered: {
      backgroundColor: theme.buttonHoveredBG,
      borderWidth: 0,
    },

    buttonOpacityDisabled: {
      opacity: 0.5,
    },

    buttonSuccess: {
      backgroundColor: theme.success,
      borderWidth: 0,
    },

    buttonSuccessHovered: {
      backgroundColor: theme.successHover,
      borderWidth: 0,
    },

    buttonSuccessPressed: {
      backgroundColor: theme.successPressed,
      borderWidth: 0,
    },

    buttonSuccessText: {
      color: theme.textDark,
    },

    buttonAdd: {
      backgroundColor: theme.add,
      borderWidth: 0,
    },

    buttonAddHovered: {
      backgroundColor: theme.addHover,
      borderWidth: 0,
    },

    buttonAddPressed: {
      backgroundColor: theme.addPressed,
      borderWidth: 0,
    },

    buttonAddText: {
      color: theme.addPressed,
    },

    buttonConfirmText: {
      paddingLeft: 20,
      paddingRight: 20,
    },

    buttonDangerText: {
      color: theme.textLight,
    },

    buttonDanger: {
      backgroundColor: theme.danger,
      borderWidth: 0,
    },

    buttonDangerHovered: {
      backgroundColor: theme.dangerHover,
      borderWidth: 0,
    },

    buttonDisabled: {
      backgroundColor: theme.buttonDefaultBG,
      borderWidth: 0,
    },

    buttonDivider: {
      borderRightWidth: 1,
      borderRightColor: theme.buttonHoveredBG,
      ...sizing.h100,
    },

    buttonSuccessDivider: {
      borderRightWidth: 1,
      borderRightColor: theme.successHover,
      ...sizing.h100,
    },

    buttonDangerDivider: {
      borderRightWidth: 1,
      borderRightColor: theme.dangerHover,
      ...sizing.h100,
    },

    calendarHeader: {
      height: variables.calendarHeaderHeight,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 15,
      paddingRight: 5,
      ...userSelect.userSelectNone,
    },

    calendarDayRoot: {
      flex: 1,
      height: 45,
      justifyContent: 'center',
      alignItems: 'center',
      ...userSelect.userSelectNone,
    },

    calendarDayContainer: {
      width: 30,
      height: 30,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: 15,
      overflow: 'hidden',
    },

    cardBG: {
      backgroundColor: theme.border,
    },

    cardSectionContainer: {
      backgroundColor: theme.cardBG,
      borderRadius: variables.componentBorderRadiusCard,
      width: 'auto',
      textAlign: 'left',
      overflow: 'hidden',
      marginBottom: 20,
      marginHorizontal: variables.sectionMargin,
    },

    cardSectionIllustration: {
      width: 'auto',
      height: variables.sectionIllustrationHeight,
    },

    cardStyleNavigator: {
      overflow: 'hidden',
      height: '100%',
    },

    cardSectionTitle: {
      fontSize: variables.fontSizeLarge,
      lineHeight: variables.lineHeightXLarge,
    },

    chatItemMessageHeaderTimestamp: {
      flexShrink: 0,
      color: theme.textSupporting,
      fontSize: variables.fontSizeSmall,
      paddingTop: 2,
    },

    checkboxWithLabelCheckboxStyle: {
      marginLeft: -2,
    },

    centeredModalStyles: (
      isSmallScreenWidth: boolean,
      isFullScreenWhenSmall: boolean,
    ) =>
      ({
        borderWidth: isSmallScreenWidth && !isFullScreenWhenSmall ? 1 : 0,
        marginHorizontal: isSmallScreenWidth ? 0 : 20,
      }) satisfies ViewStyle,

    colorSchemeStyle: (colorScheme: ColorScheme) => ({colorScheme}),

    checkedContainer: {
      backgroundColor: theme.checkBox,
    },

    closePageButton: {
      position: 'absolute',
      top: 40,
      right: 10,
      padding: 10,
      zIndex: 10,
      backgroundColor: theme.transparent,
    },

    colorMutedReversed: {
      color: theme.textMutedReversed,
    },

    colorMuted: {
      color: theme.textSupporting,
    },

    colorReversed: {
      color: theme.textReversed,
    },

    componentSizeSmall: {
      width: variables.componentSizeSmall,
      height: variables.componentSizeSmall,
    },

    componentSizeNormalSmall: {
      width: variables.componentSizeNormalSmall,
      height: variables.componentSizeNormalSmall,
    },

    componentSizeNormal: {
      width: variables.componentSizeNormal,
      height: variables.componentSizeNormal,
    },

    contextMenuItemPopoverMaxWidth: {
      maxWidth: 375,
    },

    createMenuContainer: {
      width: variables.sideBarWidth - 40,
      paddingVertical: variables.componentBorderRadiusLarge,
    },

    createMenuPositionSidebar: (windowHeight: number) =>
      ({
        horizontal: 18,
        // Menu should be displayed 12px above the floating action button.
        // To achieve that sidebar must be moved by: distance from the bottom of the sidebar to the fab (variables.fabBottom) + fab height (variables.componentSizeLarge) + distance above the fab (12px)
        vertical:
          windowHeight -
          (variables.fabBottom + variables.componentSizeLarge + 12),
      }) satisfies AnchorPosition,

    createMenuHeaderText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeLabel,
      color: theme.textSupporting,
    },

    datePickerRoot: {
      position: 'relative',
      zIndex: 99,
    },

    datePickerPopover: {
      backgroundColor: theme.appBG,
      width: '100%',
      alignSelf: 'center',
      zIndex: 100,
      marginTop: 8,
    },

    drinkTypesViewTab: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      height: variables.sessionDrinksTabHeight,
      ...spacing.mh3,
    },

    drinkTypesViewIconContainer: {
      alignItems: 'center',
      justifyContent: 'center',
      width: variables.componentSizeSmall,
      height: variables.componentSizeSmall,
      ...spacing.mh1,
    },

    defaultModalContainer: {
      backgroundColor: theme.componentBG,
      borderColor: theme.transparent,
    },

    modalAnimatedContainer: {width: '100%'},

    modalContainerBox: {
      zIndex: 2,
      opacity: 1,
      backgroundColor: 'transparent',
    },

    modalBackdrop: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: 'black',
    },

    displayNameTooltipEllipsis: {
      position: 'absolute',
      opacity: 0,
      right: 0,
      bottom: 0,
    },

    dotIndicatorMessage: {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
    },

    draggableTopBar: {
      height: 30,
      width: '100%',
    },

    drinkingSessionOverview: {
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'flex-start',
      ...spacing.p1,
      // width: '100%',
      // height: '100%',
    },

    avatarInnerText: {
      color: theme.text,
      fontSize: variables.fontSizeSmall,
      lineHeight: undefined,
      marginLeft: -3,
      textAlign: 'center',
    },

    avatarInnerTextSmall: {
      color: theme.text,
      fontSize: variables.fontSizeExtraSmall,
      lineHeight: undefined,
      marginLeft: -2,
      textAlign: 'center',
    },

    avatar: {
      height: variables.avatarSizeNormal,
      width: variables.avatarSizeNormal,
      borderRadius: variables.avatarSizeNormal / 2,
    },

    avatarSmallNormal: {
      height: variables.avatarSizeSmallNormal,
      width: variables.avatarSizeSmallNormal,
      borderRadius: variables.avatarSizeSmallNormal / 2,
    },

    avatarSmall: {
      height: variables.avatarSizeSmall,
      width: variables.avatarSizeSmall,
      borderRadius: variables.avatarSizeSmall / 2,
    },

    avatarSmaller: {
      height: variables.avatarSizeSmaller,
      width: variables.avatarSizeSmaller,
      borderRadius: variables.avatarSizeSmaller / 2,
    },

    avatarNormal: {
      height: variables.avatarSizeNormal,
      width: variables.avatarSizeNormal,
      borderRadius: variables.avatarSizeNormal / 2,
    },

    avatarMedium: {
      height: variables.avatarSizeMedium,
      width: variables.avatarSizeMedium,
      borderRadius: variables.avatarSizeMedium / 2,
    },

    avatarLarge: {
      height: variables.avatarSizeLarge,
      width: variables.avatarSizeLarge,
      borderRadius: variables.avatarSizeLarge / 2,
    },

    avatarXLarge: {
      height: variables.avatarSizeXLarge,
      width: variables.avatarSizeXLarge,
      borderRadius: variables.avatarSizeXLarge / 2,
    },

    avatarMargin: {
      marginRight: variables.avatarChatSpacing,
    },

    avatarMarginChat: {
      marginRight: variables.avatarChatSpacing - 12,
    },

    avatarMarginSmall: {
      marginRight: variables.avatarChatSpacing - 4,
    },

    avatarMarginSmaller: {
      marginRight: variables.avatarChatSpacing - 4,
    },

    editProfileImageContainer: (screenWidth: number) =>
      ({
        position: 'absolute',
        height: variables.avatarSizeXLarge / 3,
        width: variables.avatarSizeXLarge / 3,
        top: variables.avatarSizeXLarge / 2 + variables.avatarSizeXLarge / 5,
        left:
          screenWidth / 2 +
          variables.avatarSizeXLarge / 2 -
          variables.avatarSizeXLarge / 4,
        borderRadius: variables.avatarSizeXLarge / 3,
        zIndex: 10,
      }) satisfies ViewStyle,

    flipUpsideDown: {
      // transform: `rotate(180deg)`,
      transform: [{rotate: '180deg'}],
    },

    floatingActionButton: {
      backgroundColor: theme.appColor,
      height: variables.floatingActionButtonSize,
      width: variables.floatingActionButtonSize,
      borderRadius: variables.floatingActionButtonSize / 2,
      alignItems: 'center',
      justifyContent: 'center',
      // The rim, then a tight shadow under a soft one. A `boxShadow` string is
      // the established pattern here (see boxShadowNone) and renders on iOS,
      // Android, and web under RN 0.81.
      boxShadow: `${FLOATING_ACTION_BUTTON_RIM}, 0 1px 3px rgba(0, 0, 0, 0.2), 0 6px 16px rgba(0, 0, 0, 0.24)`,
    },

    // Liquid Glass variant of the FAB (iOS 26+). No backgroundColor (the fill
    // is the tint layer below) and no manual shadow: Liquid Glass draws its own
    // adaptive shadow, so stacking one would double the depth cue.
    floatingActionButtonGlass: {
      height: variables.floatingActionButtonSize,
      width: variables.floatingActionButtonSize,
      borderRadius: variables.floatingActionButtonSize / 2,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },

    // Fades in over the glass to signal the "close" (X) state; mirrors the
    // fallback button's appColor -> buttonDefaultBG interpolation.
    floatingActionButtonGlassOverlay: {
      backgroundColor: theme.buttonDefaultBG,
      borderRadius: variables.floatingActionButtonSize / 2,
      boxShadow: FLOATING_ACTION_BUTTON_RIM,
    },

    // Opaque brand fill laid behind a glass FAB's content. `glassEffectStyle`
    // "regular" only tints translucently, so a glass FAB reads as the brand
    // color over a dark backdrop (the bottom tab bar) but washes out over light
    // screen content. For a FAB that floats over arbitrary content (the social
    // search button) this fill emulates Apple's more opaque `.glassProminent`
    // look, keeping the glass rim and adaptive shadow while guaranteeing the
    // brand-color background everywhere.
    floatingActionButtonGlassTint: {
      backgroundColor: theme.appColor,
      borderRadius: variables.floatingActionButtonSize / 2,
      boxShadow: FLOATING_ACTION_BUTTON_RIM,
    },

    // Fades in over the yellow while the button is held. It carries the rim
    // too, since it covers the one under it.
    floatingActionButtonPressed: {
      backgroundColor: theme.successPressed,
      borderRadius: variables.floatingActionButtonSize / 2,
      boxShadow: FLOATING_ACTION_BUTTON_RIM,
    },

    // The red dot that says a session is live, on the rim at the top right. It
    // sits in a ring of the page's colour, which parts it from the yellow.
    floatingActionButtonLiveDotRing: {
      position: 'absolute',
      top: 1 - variables.floatingActionButtonLiveDotRing,
      right: 1 - variables.floatingActionButtonLiveDotRing,
      width:
        variables.floatingActionButtonLiveDotSize +
        2 * variables.floatingActionButtonLiveDotRing,
      height:
        variables.floatingActionButtonLiveDotSize +
        2 * variables.floatingActionButtonLiveDotRing,
      borderRadius:
        variables.floatingActionButtonLiveDotSize / 2 +
        variables.floatingActionButtonLiveDotRing,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.appBG,
    },

    floatingActionButtonLiveDot: {
      width: variables.floatingActionButtonLiveDotSize,
      height: variables.floatingActionButtonLiveDotSize,
      borderRadius: variables.floatingActionButtonLiveDotSize / 2,
      backgroundColor: theme.danger,
    },

    // Anchors the start-session FAB to the bottom-right of a screen. The
    // `bottom` offset is applied by the caller (= bottom tab bar height + a
    // margin) so the FAB floats clearly above the native tab bar.
    floatingActionButtonContainer: {
      position: 'absolute',
      right: 20,
    },

    // Dev-only floating button (top-right) that toggles the Test Tools modal.
    // The `top` offset is applied by the caller to clear the safe-area inset.
    // Rendered only by <DevMenuButton />, which is gated to non-production
    // builds, so these styles never reach users.
    devMenuButtonContainer: {
      position: 'absolute',
      right: variables.spacing2,
      zIndex: 10,
    },

    devMenuButton: {
      height: variables.componentSizeNormal,
      width: variables.componentSizeNormal,
      borderRadius: variables.componentSizeNormal / 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.cardBG,
      borderWidth: 1,
      borderColor: theme.border,
      opacity: 0.9,
      boxShadow: '0 2px 8px rgba(0, 0, 0, 0.2)',
    },

    highlightBG: {
      backgroundColor: theme.highlightBG,
    },

    appBG: {
      backgroundColor: theme.appBG,
    },

    fontSizeLabel: {
      fontSize: variables.fontSizeLabel,
    },

    fontWeightNormal: {
      fontWeight: FontUtils.fontWeight.normal,
    },

    formHelp: {
      color: theme.textSupporting,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
      marginBottom: 4,
    },

    formError: {
      color: theme.textError,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.formErrorLineHeight,
      marginBottom: 4,
    },

    formSuccess: {
      color: theme.success,
      fontSize: variables.fontSizeLabel,
      lineHeight: 18,
      marginBottom: 4,
    },

    fullScreen: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      height: '100%',
      width: '100%',
    },

    fullScreenLoading: {
      backgroundColor: theme.componentBG,
      // opacity: 0.8,
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 10,
    },

    fullScreenCenteredContent: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      overflow: 'hidden',
    },

    grayHeader: {
      backgroundColor: theme.cardBG,
      ...sizing.mnw100,
      ...spacing.p3,
    },

    headerBar: {
      overflow: 'hidden',
      justifyContent: 'center',
      display: 'flex',
      height: variables.contentHeaderHeight,
      width: '100%',
    },

    headerBarDesktopHeight: {
      height: variables.contentHeaderDesktopHeight,
    },

    headerEnvBadge: {
      position: 'absolute',
      bottom: -8,
      left: -8,
      height: 12,
      width: 22,
      paddingLeft: 4,
      paddingRight: 4,
      alignItems: 'center',
      zIndex: -1,
    },

    headerEnvBadgeText: {
      fontSize: 7,
      fontWeight: FontUtils.fontWeight.bold,
      lineHeight: undefined,
    },

    headerProgressBarContainer: {
      position: 'absolute',
      width: '100%',
      zIndex: -1,
    },

    headerProgressBar: {
      width: variables.componentSizeMedium,
      height: variables.iconSizeXXXSmall,
      borderRadius: variables.componentBorderRadiusRounded,
      backgroundColor: theme.border,
      alignSelf: 'center',
    },

    headerProgressBarFill: {
      borderRadius: variables.componentBorderRadiusRounded,
      height: '100%',
      backgroundColor: theme.success,
    },

    imageCropBG: {
      backgroundColor: theme.imageCropBackgroundColor,
    },

    invisiblePopover: {
      position: 'absolute',
      opacity: 0,
      left: -9999,
    },

    makeSlideInTranslation: (translationType: Translation, fromValue: number) =>
      ({
        from: {
          [translationType]: fromValue,
        },
        to: {
          [translationType]: 0,
        },
      }) satisfies CustomAnimation,

    headerText: {
      color: theme.heading,
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeNormal,
    },

    hiddenElementOutsideOfWindow: {
      position: 'absolute',
      top: -10000,
      left: 0,
      opacity: 0,
    },

    hoveredComponentBG: {
      backgroundColor: theme.hoverComponentBG,
    },

    loginHeroHeader: {
      ...FontUtils.fontFamily.platform.EXP_NEW_KANSAS_MEDIUM,
      color: theme.success,
      textAlign: 'center',
    },

    loginHeroBody: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeSignInHeroBody,
      color: theme.text, // was .textLight
      textAlign: 'center',
    },

    menuItemError: {
      position: 'absolute',
      bottom: -4,
      left: 20,
      right: 20,
    },

    menuItemTextContainer: {
      minHeight: variables.componentSizeNormal,
    },

    menuItemRowFlex: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },

    nativeOverlayStyles: (current: OverlayStylesParams) =>
      ({
        position: 'absolute',
        backgroundColor: theme.overlay,
        width: '100%',
        height: '100%',
        opacity: current.progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, variables.overlayOpacity],
          extrapolate: 'clamp',
        }),
      }) satisfies ViewStyle,

    noBorderRadius: {
      borderRadius: 0,
    },

    noBorder: {
      borderWidth: 0,
      borderTopWidth: 0,
      borderBottomWidth: 0,
      borderLeftWidth: 0,
      borderRightWidth: 0,
    },

    noResultsText: {
      fontSize: variables.fontSizeNormal,
      textAlign: 'center',
      ...spacing.mt3,
    },

    noRightBorderRadius: {
      borderTopRightRadius: 0,
      borderBottomRightRadius: 0,
    },

    noLeftBorderRadius: {
      borderTopLeftRadius: 0,
      borderBottomLeftRadius: 0,
    },

    noSelect: {
      boxShadow: 'none',
      outlineWidth: 0,
    },

    shadowStrong: {
      textShadowColor: theme.shadow,
      textShadowOffset: {width: 1, height: 1},
      textShadowRadius: 8,
      elevation: 5,
      zIndex: 1,
    },

    sessionUnitCountText: (color: CalendarColors) =>
      ({
        color,
        ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
        fontSize: variables.sessionUnitCountFontSize,
      }) satisfies TextStyle,

    // The session screen's summary row: the units so far, sized to lead the
    // row without taking the screen the way the legacy headline number does.
    sessionSummaryUnits: {
      color: theme.text,
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.sessionSummaryUnitsFontSize,
      lineHeight: variables.sessionSummaryUnitsLineHeight,
      fontVariant: ['tabular-nums'],
    },

    // The units scale that closes the summary row, in place of a divider. Its
    // margin and height add up to what a divider with `pb2` takes.
    sessionUnitsScale: {
      flexDirection: 'row',
      gap: 3,
      marginTop: 3,
      marginHorizontal: 16,
    },

    sessionUnitsScaleSegment: {
      flex: 1,
      height: 6,
      borderRadius: 3,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.cardBG,
    },

    sessionUnitsScaleSegmentFilled: (color: string, edge: string) =>
      ({
        borderColor: edge,
        backgroundColor: color,
      }) satisfies ViewStyle,

    // One drink type's count in the summary row: its icon and a number.
    sessionSummaryTally: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      height: 28,
      paddingLeft: 6,
      paddingRight: 10,
      borderRadius: 14,
      backgroundColor: theme.cardBG,
    },

    sessionSummaryTallyText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLabel,
      color: theme.textSupporting,
      fontVariant: ['tabular-nums'],
    },

    // A session's units, duration and drinks, as its feed card, its page and the
    // photo viewer draw them (docs/session-feed.md, 8.5). Three lines of drinks
    // make the row grow instead of running into the scale.
    sessionNumberRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: variables.sessionSummaryUnitsLineHeight,
    },

    sessionNumberLabels: {
      flexShrink: 0,
      marginLeft: 8,
    },

    sessionNumberDrinks: {
      flex: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      marginLeft: 12,
      columnGap: 12,
      rowGap: 4,
    },

    sessionNumberDrink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },

    // The bar under that row, the night drink by drink. It ends a card or a
    // photo, so it has no inset, and whatever holds it clips its corners.
    sessionNumberScale: {
      flexDirection: 'row',
      height: SESSION_SCALE_HEIGHT,
    },

    // One drink's share of the bar. The gap after it is part of the share, so
    // a unit is as long on every card, whatever the number of drinks.
    sessionNumberBlock: (share: number, hasGap: boolean) =>
      ({
        width: `${share * 100}%`,
        paddingRight: hasGap ? SESSION_SCALE_GAP : 0,
      }) satisfies ViewStyle,

    // A block or a blackout: all of it is the outline, and the fill leaves 1
    // of it to see. In a card's rounded corners the card cuts it to shape.
    sessionNumberPiece: (edge: string) =>
      ({
        flex: 1,
        padding: 1,
        backgroundColor: edge,
      }) satisfies ViewStyle,

    sessionNumberPieceClip: {
      flex: 1,
      overflow: 'hidden',
    },

    // In a card's corner, at least as high and as wide as the card's radius,
    // tied to that corner and cut off by the clip on the other sides. A radius
    // larger than its view is scaled down, and the curve would leave the
    // card's. Elsewhere, the clip's own size.
    sessionNumberPieceFill: (
      color: string,
      leftRadius: number,
      rightRadius: number,
    ) => {
      const radius = Math.max(leftRadius, rightRadius);
      const isRightOnly = leftRadius === 0 && rightRadius > 0;
      const isLeftOnly = rightRadius === 0 && leftRadius > 0;
      return {
        position: 'absolute',
        bottom: 0,
        left: isRightOnly ? undefined : 0,
        right: isLeftOnly ? undefined : 0,
        width: isLeftOnly || isRightOnly ? '100%' : undefined,
        minWidth: radius,
        height: Math.max(radius, SESSION_SCALE_HEIGHT),
        borderBottomLeftRadius: Math.max(0, leftRadius - 1),
        borderBottomRightRadius: Math.max(0, rightRadius - 1),
        backgroundColor: color,
      } satisfies ViewStyle;
    },

    // One session in the Home feed (docs/session-feed.md, 8.3). Everything is
    // clipped to the card, because a photo and the scale run to its edges.
    sessionFeedCard: {
      marginBottom: 12,
      borderRadius: 12,
      overflow: 'hidden',
      backgroundColor: theme.cardBG,
    },

    // Who and when. The room on the right belongs to the "..." button, which
    // lies over the row instead of in it: it's a button of its own, and the
    // card around it is another.
    sessionFeedWho: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      height: 44 + 10,
      paddingTop: 10,
      paddingLeft: 12,
      paddingRight: 44,
    },

    // With nothing between the two rows, the number comes a little closer.
    sessionFeedNumber: {
      paddingTop: 6,
    },

    sessionFeedMenuButton: {
      position: 'absolute',
      top: 10,
      right: 0,
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // The name with "Live" or "Only you" beside it. Only the name gives way.
    sessionFeedNameRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },

    sessionFeedPrivate: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },

    // A text that's only there to be measured.
    measuredText: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      opacity: 0,
      pointerEvents: 'none',
    },

    sessionFeedPhotoCount: {
      position: 'absolute',
      top: 12,
      right: 12,
      height: 24,
      paddingHorizontal: 10,
      borderRadius: 12,
      justifyContent: 'center',
    },

    // The dots for several photos, centred above the number on the photo
    // (docs/session-feed.md, 8.4). The shade grows by their height and the gap.
    sessionPhotoDots: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 6,
      height: 8,
      marginBottom: 8,
    },

    sessionPhotoDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },

    // An outer dot with more photos beyond it.
    sessionPhotoDotSmall: {
      transform: [{scale: 0.6}],
    },

    // The shade under the number on a photo: as tall as the number and the
    // scale, and this much more to fade out in.
    sessionFeedPhotoShade: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      paddingTop: 52,
    },

    // Closer than on a plain card, where the number has only text above it.
    sessionFeedPhotoScale: {
      marginTop: 6,
    },

    // Between the line under the calendar and the first card.
    sessionFeedGap: {
      height: 16,
    },

    // Level with the start button on the other side, and never as far as it.
    sessionFeedNewButtonContainer: {
      position: 'absolute',
      left: 20,
      right: 20 + variables.floatingActionButtonSize + 12,
      flexDirection: 'row',
    },

    sessionFeedNewButton: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      gap: 8,
      height: 44,
      paddingLeft: 8,
      paddingRight: 14,
      borderWidth: 1,
      borderRadius: 22,
      borderColor: theme.border,
      backgroundColor: theme.appBG,
      boxShadow: '0 4px 12px rgba(0, 0, 0, 0.16)',
    },

    // A face in a ring of the background, so the ones behind it read as behind.
    sessionFeedNewButtonFace: {
      borderWidth: 2,
      borderRadius: variables.avatarSizeSmall / 2,
      borderColor: theme.appBG,
      backgroundColor: theme.appBG,
    },

    sessionFeedNewButtonFaceBehind: {
      marginLeft: -8,
    },

    sessionFeedEnd: {
      alignItems: 'center',
      paddingTop: 28,
      paddingBottom: 96,
      paddingHorizontal: 24,
    },

    sessionFeedBackToTop: {
      height: 44,
      marginTop: 8,
      paddingHorizontal: 16,
      justifyContent: 'center',
    },

    sessionFeedMenuHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 20,
      paddingBottom: 8,
    },

    sessionMenuHeader: {
      paddingHorizontal: 20,
      paddingBottom: 12,
    },

    // The two answers to "who sees your new sessions?" (docs/session-feed.md,
    // 8.10): the one-time screen before the feed and Settings > Privacy.
    sessionVisibilityChoices: {
      gap: 8,
    },

    sessionVisibilityChoice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 64,
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: theme.border,
      backgroundColor: theme.cardBG,
    },

    sessionVisibilityChoiceRing: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 2,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // The outline of the chosen answer and its ring.
    sessionVisibilityChoiceChosen: {
      borderColor: theme.text,
    },

    sessionVisibilityChoiceDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: theme.appColor,
    },

    sessionVisibilityChoiceTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightXLarge,
    },

    // The one-time screen before the feed first shows (8.10). The preview is
    // a strip of the Home feed: a real card at 60% on a sheet of the screen's
    // own colour, cut off at the bottom.
    // The screen itself is the app's width: the frame on a desktop browser.
    feedIntroScreen: {
      flex: 1,
      width: '100%',
      alignSelf: 'center',
      backgroundColor: theme.appBG,
    },

    feedIntroPreview: {
      height: 238,
      overflow: 'hidden',
      backgroundColor: theme.cardBG,
    },

    feedIntroPreviewSheet: {
      position: 'absolute',
      top: 20,
      left: 0,
      right: 0,
      paddingTop: 12,
      paddingHorizontal: 16,
      paddingBottom: 60,
      borderRadius: 24,
      backgroundColor: theme.appBG,
      boxShadow: '0 8px 32px rgba(0, 0, 0, 0.12)',
      transform: [{scale: 0.6}],
      transformOrigin: 'top center',
    },

    feedIntroBody: {
      paddingTop: 20,
      paddingHorizontal: 20,
      paddingBottom: 8,
    },

    feedIntroText: {
      color: theme.textSupporting,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightXLarge,
    },

    feedIntroFooter: {
      paddingTop: 16,
      paddingHorizontal: 20,
      gap: 12,
    },

    // The header pads its right-hand group for buttons narrower than these.
    sessionSummaryActions: {
      flexDirection: 'row',
      marginRight: -12,
    },

    // The capture screen's header row. The shared header pads its right-hand
    // group for icon buttons, which leaves a labelled button too far in, so
    // this row sets its own edges: the button ends on the page margin.
    sessionHeaderBar: {
      flexDirection: 'row',
      alignItems: 'center',
      height: variables.contentHeaderHeight,
      width: '100%',
      paddingLeft: 8,
      paddingRight: 16,
    },

    sessionHeaderTitle: {
      flex: 1,
      minWidth: 0,
      marginRight: 12,
    },

    sessionNameButton: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      maxWidth: '100%',
      gap: 6,
    },

    // The name while it is being typed over, in the place it is shown.
    sessionNameInput: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLarge,
      color: theme.heading,
      width: '100%',
      height: 32,
      paddingVertical: 0,
      paddingHorizontal: 8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.success,
      backgroundColor: theme.cardBG,
    },

    // "End session" is an outline, so the yellow on this screen stays with
    // logging a drink.
    sessionEndButton: {
      backgroundColor: theme.transparent,
      borderWidth: 1.5,
      borderColor: theme.textSupporting,
    },

    // Invite (and, on a shared session, who's in it) before "End session":
    // a small round control on the tabs' own fill, so it reads as part of
    // the header and never as something to log a drink with.
    sessionPeopleButton: {
      height: 36,
      minWidth: 36,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 8,
      borderRadius: 18,
      backgroundColor: theme.cardBG,
    },

    // The same control once the session is shared: the members' faces,
    // overlapping, and how many there are. Clipped to its round shape, or the
    // cut-out around the host's crown would dent the edge.
    sessionPeopleButtonShared: {
      overflow: 'hidden',
      paddingLeft: 6,
      paddingRight: 10,
      gap: 6,
    },

    sessionPeopleAvatars: {
      flexDirection: 'row',
      alignItems: 'center',
    },

    sessionPeopleAvatar: {
      height: variables.avatarSizeSmaller,
      width: variables.avatarSizeSmaller,
      borderRadius: variables.avatarSizeSmaller / 2,
      borderWidth: 2,
      borderColor: theme.cardBG,
    },

    sessionPeopleAvatarOverlap: {
      marginLeft: -8,
    },

    // The crown a shared session's host wears, tilted on the top left of
    // their photo (`SessionMemberAvatar`).
    sessionHostCrown: {
      position: 'absolute',
      alignItems: 'center',
      justifyContent: 'center',
      transform: [{rotate: '-24deg'}],
    },

    sessionPeopleCount: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.heading,
      fontSize: variables.fontSizeNormal,
    },

    // A session's join code on the invite screen, big enough to read out
    // across a table. The space between its halves is part of the text.
    sessionJoinCode: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.heading,
      fontSize: variables.fontSizeHero,
      lineHeight: 44,
      letterSpacing: 6,
      textAlign: 'center',
    },

    // The two tabs under the header, drawn as one segmented control.
    sessionTabs: {
      flexShrink: 0,
      flexDirection: 'row',
      gap: 4,
      marginHorizontal: 12,
      marginBottom: 8,
      padding: 4,
      borderRadius: 14,
      backgroundColor: theme.cardBG,
    },

    sessionTab: {
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },

    sessionTabActive: {
      backgroundColor: theme.buttonDefaultBG,
    },

    sessionTabText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeNormal,
      color: theme.textSupporting,
    },

    sessionTabTextActive: {
      color: theme.text,
    },

    // A tab's content while the other tab shows. It stays mounted, and its
    // drag gestures have to work when it comes back.
    sessionTabPanelHidden: {
      ...hiddenKeepingGestures,
    },

    // Where drinks are logged on the session screen: a wheel that picks the
    // drink, a stepper each for its size and strength, and one button.
    addDrinkPanel: {
      flex: 1,
      minHeight: 0,
      justifyContent: 'flex-end',
      gap: 10,
      paddingTop: 4,
      paddingBottom: 16,
      paddingHorizontal: 14,
    },

    // The wheel takes the room the rest of the screen leaves. It is never
    // taller than its rows could fill without one showing twice.
    drinkWheel: {
      flex: 1,
      minHeight: variables.drinkWheelRowHeight * 1.5,
      maxHeight: variables.drinkWheelRowHeight * 6,
      overflow: 'hidden',
      ...userSelect.userSelectNone,
    },

    // The middle of the wheel, where the row that gets logged sits.
    drinkWheelBand: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: '50%',
      height: variables.drinkWheelRowHeight + 4,
      marginTop: -(variables.drinkWheelRowHeight + 4) / 2,
      borderRadius: 18,
      borderWidth: 2,
      borderColor: theme.success,
      backgroundColor: theme.cardBG,
    },

    // Every row is laid at the middle; the wheel moves it from there.
    drinkWheelRow: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: '50%',
      height: variables.drinkWheelRowHeight,
      marginTop: -variables.drinkWheelRowHeight / 2,
    },

    // The left padding is the right one plus the width of the count's box,
    // so what lies between them is centred on the wheel.
    drinkWheelRowContent: {
      height: variables.drinkWheelRowHeight,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 56,
      paddingRight: 22,
    },

    // The icon and name, as a pair in the middle of the row.
    drinkWheelRowLabel: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 14,
    },

    drinkWheelRowIcon: {
      width: 40,
      alignItems: 'center',
    },

    drinkWheelRowName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flexShrink: 1,
      fontSize: 21,
      lineHeight: 26,
      color: theme.text,
    },

    // Where a row's count goes, at its right end. It keeps its width when
    // the row has no count, so every row is centred the same way.
    drinkWheelRowTallyBox: {
      width: 34,
      alignItems: 'flex-end',
    },

    // How many of the type the session holds so far.
    drinkWheelRowTally: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeNormal,
      color: theme.success,
      fontVariant: ['tabular-nums'],
    },

    servingSteppers: {
      flexDirection: 'row',
      gap: 10,
    },

    servingStepper: {
      flex: 1,
      minWidth: 0,
      alignItems: 'center',
      gap: 2,
      paddingTop: 8,
      paddingBottom: 6,
      paddingHorizontal: 6,
      borderRadius: 16,
      backgroundColor: theme.cardBG,
    },

    servingStepperLabel: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeSmall,
      lineHeight: 14,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      color: theme.textSupporting,
    },

    servingStepperRow: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },

    servingStepperValue: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flexShrink: 1,
      fontSize: variables.fontSizeLarge,
      color: theme.text,
      fontVariant: ['tabular-nums'],
    },

    servingStepperButton: {
      width: 46,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: theme.buttonDefaultBG,
    },

    // The end of the steps: the button stays where it is and goes quiet.
    servingStepperButtonDisabled: {
      opacity: 0.35,
    },

    addDrinkButton: {
      height: 66,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingHorizontal: 20,
      borderRadius: 18,
      backgroundColor: theme.success,
    },

    addDrinkButtonText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flexShrink: 1,
      fontSize: variables.fontSizeLarge,
      color: theme.textDark,
    },

    // The sheet a logged drink opens: section labels and rows of choices
    // that share the sheet's width.
    captureSheetLabel: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeSmall,
      lineHeight: 14,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      color: theme.textSupporting,
      marginTop: 12,
      marginBottom: 6,
      marginHorizontal: 2,
    },

    captureChipRow: {
      flexDirection: 'row',
      gap: 6,
    },

    captureChipWrapper: {
      flex: 1,
      minWidth: 0,
    },

    captureChip: {
      minHeight: 46,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 4,
      paddingHorizontal: 4,
      borderRadius: 12,
      backgroundColor: theme.hoverComponentBG,
    },

    captureChipSelected: {
      backgroundColor: theme.success,
    },

    captureChipText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLabel,
      lineHeight: 16,
      textAlign: 'center',
      color: theme.text,
    },

    captureChipTextSelected: {
      color: theme.textDark,
    },

    // The second line of a choice that has one (a serving's strength).
    captureChipDetail: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeSmall,
      lineHeight: 14,
      textAlign: 'center',
      color: theme.textSupporting,
      fontVariant: ['tabular-nums'],
    },

    // The newest drinks on the session screen: a card under the totals with
    // a label, a way into the whole session, and a row per drink.
    sessionDrinkStrip: {
      marginTop: 8,
      marginHorizontal: 12,
      marginBottom: 8,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: theme.border,
      overflow: 'hidden',
    },

    sessionDrinkStripHeader: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingLeft: 16,
      paddingRight: 6,
    },

    sessionDrinkStripLabel: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeSmall,
      lineHeight: 14,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      color: theme.textSupporting,
    },

    sessionDrinkStripDoor: {
      height: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingLeft: 10,
      paddingRight: 6,
      borderRadius: 10,
    },

    sessionDrinkStripDoorText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLabel,
      color: theme.text,
      fontVariant: ['tabular-nums'],
    },

    sessionDrinkStripHint: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeLabel,
      color: theme.textSupporting,
      paddingHorizontal: 16,
      paddingBottom: 14,
    },

    // One drink in the session screen's list: when, what, and a way in.
    // Whose drink a row of a shared session is, after the drink's name.
    sessionDrinkRowAvatar: {
      height: variables.avatarSizeSubscript,
      width: variables.avatarSizeSubscript,
      borderRadius: variables.avatarSizeSubscript / 2,
    },

    sessionDrinkRow: {
      // The strip reserves this much for each row it can show, so a row must
      // not come out taller, also with the largest text size: hence the
      // little padding.
      minHeight: variables.sessionDrinkRowHeight,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 2,
      paddingLeft: 16,
      paddingRight: 12,
    },

    // Fixed width, so the drink names line up down the list instead of
    // stepping in and out with the width of "9:05" against "11:47".
    sessionDrinkRowTime: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      width: 44,
      fontSize: variables.fontSizeLabel,
      color: theme.textSupporting,
      fontVariant: ['tabular-nums'],
    },

    sessionDrinkRowIcon: {
      width: 28,
      alignItems: 'center',
    },

    sessionDrinkRowName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.fontSizeNormalHeight,
      color: theme.text,
    },

    sessionDrinkRowDetail: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeLabel,
      lineHeight: 17,
      color: theme.textSupporting,
      fontVariant: ['tabular-nums'],
    },

    // A row that is removed by swiping it left: the strip it uncovers, the
    // part that slides, and the wash that marks a row as just added.
    swipeRow: {
      overflow: 'hidden',
    },

    swipeRowStrip: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      alignItems: 'flex-end',
      justifyContent: 'center',
      paddingRight: 22,
      backgroundColor: theme.danger,
    },

    swipeRowStripText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLabel,
      color: theme.textLight,
    },

    // The buttons a row uncovers when it's dragged left. They come in with it
    // from the right, side by side, because the row is see-through: behind it
    // they would show.
    swipeRevealActions: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      flexDirection: 'row',
      alignItems: 'stretch',
    },

    swipeRevealAction: {
      width: 72,
      height: '100%',
      marginLeft: 8,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderRadius: 12,
    },

    swipeRevealActionText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeSmall,
      lineHeight: variables.lineHeightSmall,
    },

    // A session's row in a list, and the "more" button over its right end. The
    // row leaves room for it.
    sessionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: 84,
      padding: 16,
    },

    sessionRowWithMenu: {
      paddingRight: 52,
    },

    sessionRowMenuButton: {
      position: 'absolute',
      top: 0,
      right: 3,
      bottom: 0,
      width: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },

    swipeRowFlash: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: theme.success,
    },

    // The undo offer after a drink is removed. It floats over the session's
    // totals in the reverse of the screen's colours.
    sessionToast: {
      position: 'absolute',
      bottom: 8,
      alignSelf: 'center',
      maxWidth: '86%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingLeft: 16,
      paddingRight: 6,
      borderRadius: 14,
      backgroundColor: theme.text,
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
    },

    sessionToastText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flexShrink: 1,
      fontSize: variables.fontSizeLabel,
      color: theme.appBG,
    },

    sessionToastAction: {
      minHeight: 44,
      justifyContent: 'center',
      paddingHorizontal: 10,
    },

    sessionToastActionText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLabel,
      color: theme.appBG,
      textDecorationLine: 'underline',
    },

    // Why a shared session took a change back, in the same look but with nothing
    // to tap. It hangs from the tabs over whichever of them is open, and has no
    // height of its own.
    sessionRejectionToastPlace: {
      zIndex: 1,
    },

    sessionRejectionToast: {
      top: 8,
      bottom: 'auto',
      paddingRight: 16,
      paddingVertical: 12,
    },

    // The same offer for a deleted session. It floats over a whole screen, so
    // it's as wide as there's room for: over the app that's up to the round
    // button in the corner, which stays free.
    deletedSessionBarPlace: {
      position: 'absolute',
      left: 20,
    },

    deletedSessionBarFloating: {
      right: 20 + variables.floatingActionButtonSize + 16,
    },

    deletedSessionBarInSheet: {
      right: 20,
      bottom: 20 + variables.componentSizeLarge + 12,
    },

    deletedSessionBar: {
      flexDirection: 'row',
      alignItems: 'center',
      width: '100%',
      maxWidth: 440,
      minHeight: 44,
      paddingLeft: 16,
      paddingRight: 6,
      borderRadius: 14,
      backgroundColor: theme.text,
      boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
    },

    numericSlider: {
      height: variables.numericSliderHeight,
      width: variables.numericSliderWidth,
    },

    headerGap: {
      // height: CONST.DESKTOP_HEADER_PADDING,
      height: 0,
    },

    iPhoneXSafeArea: {
      backgroundColor: theme.inverse,
      flex: 1,
    },

    link: link(theme),

    navigationScreenCardStyle: {
      backgroundColor: theme.appBG,
      height: '100%',
    },

    componentHeightLarge: {
      height: variables.inputHeight,
    },

    maintenanceBeaverImage: (smallerScreenSize: number) =>
      ({
        width: smallerScreenSize * 0.75,
        height: smallerScreenSize * 0.75,
        borderRadius: 12,
      }) satisfies ViewStyle,

    halfScreenWidth: (screenWidth: number) =>
      ({
        width: screenWidth * 0.5,
      }) satisfies ViewStyle,

    offlineFeedback: {
      deleted: {
        textDecorationLine: 'line-through',
        textDecorationStyle: 'solid',
      },
      pending: {
        opacity: 0.5,
      },
      default: {
        // fixes a crash on iOS when we attempt to remove already unmounted children
        // see https://github.com/Expensify/App/issues/48197 for more details
        // it's a temporary solution while we are working on a permanent fix
        opacity: Platform.OS === 'ios' ? 0.99 : undefined,
      },
      error: {
        flexDirection: 'row',
        alignItems: 'center',
      },
      container: {
        ...spacing.pv2,
      },
      textContainer: {
        flexDirection: 'column',
        flex: 1,
      },
      text: {
        color: theme.textSupporting,
        verticalAlign: 'middle',
        fontSize: variables.fontSizeLabel,
      },
      errorDot: {
        marginRight: 12,
      },
    },

    opacity0: {
      opacity: 0,
    },

    opacitySemiTransparent: {
      opacity: 0.5,
    },

    opacity1: {
      opacity: 1,
    },

    orDelimiterContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      ...sizing.w100,
      ...spacing.mv4,
    },

    orDelimiterLine: {
      flex: 1,
      height: 1,
      backgroundColor: theme.textSupporting,
      ...spacing.mh2,
    },

    overlayStyles: (current: OverlayStylesParams, isModalOnTheLeft: boolean) =>
      ({
        ...positioning.pFixed,
        // We need to stretch the overlay to cover the sidebar and the translate animation distance.
        left: isModalOnTheLeft ? 0 : -2 * variables.sideBarWidth,
        top: 0,
        bottom: 0,
        right: isModalOnTheLeft ? -2 * variables.sideBarWidth : 0,
        backgroundColor: theme.overlay,
        opacity: current.progress.interpolate({
          inputRange: [0, 1],
          outputRange: [0, variables.overlayOpacity],
          extrapolate: 'clamp',
        }),
      }) satisfies ViewStyle,

    pageWrapper: {
      width: '100%',
      alignItems: 'center',
      padding: 20,
    },

    peopleRow: {
      width: '100%',
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      ...spacing.ph5,
    },

    peopleRowBorderBottom: {
      borderColor: theme.border,
      borderBottomWidth: 1,
      ...spacing.pb2,
    },

    pointerEventsNone,

    pointerEventsAuto,

    pointerEventsBoxNone,

    popoverMenuItem: {
      flexDirection: 'row',
      borderRadius: 0,
      paddingHorizontal: 20,
      paddingVertical: 12,
      justifyContent: 'space-between',
      width: '100%',
    },

    popoverMenuIcon: {
      width: variables.componentSizeNormal,
      justifyContent: 'center',
      alignItems: 'center',
    },

    popoverMenuText: {
      fontSize: variables.fontSizeNormal,
      color: theme.heading,
    },

    popoverMenuOffset: (windowWidth: number) =>
      ({
        ...getPopOverVerticalOffset(180),
        horizontal: windowWidth - 355,
      }) satisfies AnchorPosition,

    profileFriendsInfoContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyItems: 'between',
      ...spacing.pv1,
      ...spacing.mh4, // Horizontal margin to align the border
    },

    statOverviewContainer: {
      height: variables.statOverviewHeight,
      ...sizing.mw100,
      flexDirection: 'row',
      flex: 1,
      justifyContent: 'space-evenly',
    },

    rightLabelMenuItem: {
      fontSize: variables.fontSizeLabel,
      color: theme.textSupporting,
    },

    rootNavigatorContainerStyles: (isSmallScreenWidth: boolean) =>
      ({
        marginLeft: isSmallScreenWidth ? 0 : variables.sideBarWidth,
        flex: 1,
      }) satisfies ViewStyle,

    RHPNavigatorContainer: (shouldUseNarrowLayout: boolean) =>
      ({
        position: 'absolute',
        right: 0,
        height: '100%',
        width: shouldUseNarrowLayout ? '100%' : variables.sideBarWidth,
        overflow: 'hidden',
      }) satisfies ViewStyle,

    onboardingNavigatorOuterView: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },

    OnboardingNavigatorInnerView: (shouldUseNarrowLayout: boolean) =>
      ({
        width: shouldUseNarrowLayout ? variables.onboardingModalWidth : '100%',
        height: shouldUseNarrowLayout ? 732 : '100%',
        maxHeight: '100%',
        borderRadius: shouldUseNarrowLayout ? 16 : 0,
        overflow: 'hidden',
      }) satisfies ViewStyle,

    sectionMenuItemTopDescription: {
      ...spacing.ph8,
      ...spacing.mhn8,
      width: 'auto',
    },

    sectionTitle: {
      ...spacing.pt2,
      ...spacing.pr3,
      ...spacing.pb4,
      paddingLeft: 13,
      fontSize: 13,
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      lineHeight: 16,
      color: theme.textSupporting,
    },

    sectionTitleSimple: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: 13,
      lineHeight: 16,
    },

    sectionMenuItem: {
      borderRadius: 8,
      paddingHorizontal: 8,
      height: 56,
      alignItems: 'center',
    },

    sessionsCalendarContainer: {
      borderColor: theme.border,
      borderTopWidth: 1,
      borderBottomWidth: 1,
    },

    // Shared period-navigation header (compact sessions calendar, Statistics
    // range navigator): label leading, controls trailing. The row is as tall as
    // the calendar library's arrow row used to be (48 + its 6px top margin), so
    // the calendar grid and the compact skeleton keep their positions.
    periodHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
    },

    // The calendar library wraps the custom header in its own row; grow to
    // fill it and inset by 4 so the label sits flush with the first tile
    // column and the last nav button with the last.
    sessionsCalendarHeader: {
      flex: 1,
      paddingHorizontal: 4,
    },

    periodHeaderLabelText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
      fontSize: variables.fontSizeLarge,
    },

    // The trailing padding keeps the label's tap target comfortable.
    periodHeaderLabel: {
      flexDirection: 'row',
      paddingRight: 8,
      paddingVertical: 4,
      alignItems: 'center',
    },

    // Subtle caret trailing the label, hinting that tapping it opens a picker
    // or an expanded view. Shown only when the label is pressable.
    periodHeaderCaret: {
      marginLeft: 4,
    },

    // Fixed-size slot for the revert / jump control or a spinner, so the nav
    // buttons after it never shift when either toggles in or out.
    periodHeaderSideSlot: {
      width: 24,
      height: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Round, outlined period-paging button; two sit at the header's trailing
    // edge.
    periodHeaderNavButton: {
      width: variables.periodHeaderNavButtonSize,
      height: variables.periodHeaderNavButtonSize,
      borderRadius: variables.periodHeaderNavButtonSize / 2,
      borderWidth: 1,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Gap before each nav button in the header (side slot to first button,
    // first button to second).
    periodHeaderNavButtonGap: {
      marginLeft: 6,
    },

    // Accent circle for the revert / jump-to-current control in the header's
    // side slot.
    periodHeaderRevert: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: theme.appColor,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Hairline ring for today in the icon gray, drawn as an overlay so the
    // tile's own geometry never changes. Inset by -1 so it sits on top of the
    // tile's 1px contrast edge rather than inside it.
    sessionsCalendarTodayRing: {
      position: 'absolute',
      top: -1,
      left: -1,
      right: -1,
      bottom: -1,
      borderRadius: variables.sessionsCalendarTileRadius,
      borderWidth: 1.5,
      borderColor: theme.icon,
    },

    sessionsCalendarWeekRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      paddingVertical: 6,
    },

    sessionsCalendarWeekCell: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },

    sessionsCalendarWeekCellBlank: {
      flex: 1,
    },

    sessionsCalendarDayNamesRow: {
      flexDirection: 'row',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.appBG,
    },

    sessionsCalendarDayNameCell: {
      flex: 1,
      alignItems: 'center',
    },

    sessionsCalendarDayNameText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.textSupporting,
      fontSize: variables.fontSizeSmall,
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },

    // Compact-calendar loading skeleton (`SessionsCalendarCompactSkeleton`).
    // These mirror the compact header geometry so the skeleton→calendar
    // handover doesn't shift layout: the custom header row (`marginTop:6`,
    // 48px tall, 4px side inset, label leading and two nav buttons trailing)
    // and the library's day-name strip (`marginTop:7`, no separator rule,
    // unlike the fullscreen `sessionsCalendarDayNamesRow`).
    sessionsCalendarCompactSkeletonHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 6,
      paddingHorizontal: 4,
      minHeight: 48,
    },

    sessionsCalendarCompactSkeletonNavButton: {
      marginLeft: 6,
    },

    sessionsCalendarCompactSkeletonDayNamesRow: {
      flexDirection: 'row',
      marginTop: 7,
    },

    sessionsCalendarCompactSkeletonDayNameCell: {
      flex: 1,
      alignItems: 'center',
      paddingTop: 2,
      paddingBottom: 7,
    },

    // Inline month-section label rendered as a FlashList sticky header.
    // Acts as both the section separator (with a thin rule on the right)
    // and the always-visible "you are here" indicator.
    sessionsCalendarMonthLabel: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: 24,
      paddingBottom: 6,
      // Match the row's 20px inset so labels (both in-flow and sticky)
      // line up with the day-name strip above and the day-cell grid below.
      paddingHorizontal: 20,
      backgroundColor: theme.appBG,
    },

    sessionsCalendarMonthLabelText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.textSupporting,
      fontSize: variables.fontSizeSmall,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      marginRight: 8,
    },

    sessionsCalendarMonthLabelRule: {
      flex: 1,
      height: 1,
      backgroundColor: theme.border,
    },

    // Per-month unit total rendered on the right of the divider, mirroring
    // the label's bold-uppercase styling so the two read as one row.
    sessionsCalendarMonthLabelTotal: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.textSupporting,
      fontSize: variables.fontSizeSmall,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
      marginLeft: 8,
    },

    // ListHeaderComponent for the fullscreen calendar — sits at the very
    // top of the week list (above the oldest loaded month) only while a
    // data fetch is in flight, so the user knows more months are coming.
    sessionsCalendarLoadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 16,
      paddingHorizontal: 20,
    },

    sessionsCalendarLoadingRowText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeSmall,
      marginLeft: 8,
    },

    sessionColorMarker: (sessionColor: CalendarColors) =>
      ({
        height: variables.sessionColorMarkerSize,
        width: variables.sessionColorMarkerSize,
        alignSelf: 'center',
        backgroundColor: sessionColor,
      }) satisfies ViewStyle,

    singleAvatar: {
      height: 24,
      width: 24,
      backgroundColor: theme.icon,
      borderRadius: 12,
    },

    singleAvatarSmall: {
      height: 16,
      width: 16,
      backgroundColor: theme.icon,
      borderRadius: 8,
    },

    singleAvatarMedium: {
      height: 52,
      width: 52,
      backgroundColor: theme.icon,
      borderRadius: 52,
    },

    searchWindowContainer: {
      flexDirection: 'row',
      height: variables.searchWindowHeight,
      ...spacing.gap2,
      // Gap above the search bar so it isn't flush against the top tab bar /
      // header. `marginTop` (not `paddingTop`) because the container has a fixed
      // height — padding would shrink the input instead of adding space above.
      ...spacing.mt3,
      ...spacing.ph2,
      ...spacing.pb2,
    },

    searchWindowTextContainer: {
      backgroundColor: theme.searchBarBG,
      flexDirection: 'row',
      flexGrow: 1,
      justifyContent: 'flex-start',
      alignItems: 'center',
      borderRadius: variables.borderRadiusSmall,
      ...spacing.ph2,
    },

    searchTableHeaderActive: {
      fontWeight: FontUtils.fontWeight.bold,
    },

    secondAvatar: {
      position: 'absolute',
      right: -18,
      bottom: -18,
      borderWidth: 2,
      borderRadius: 14,
      borderColor: 'transparent',
    },

    secondAvatarSmall: {
      position: 'absolute',
      right: -14,
      bottom: -14,
      borderWidth: 2,
      borderRadius: 10,
      borderColor: 'transparent',
    },

    secondAvatarMedium: {
      position: 'absolute',
      right: -36,
      bottom: -36,
      borderWidth: 3,
      borderRadius: 52,
      borderColor: 'transparent',
    },

    secondAvatarSubscript: {
      position: 'absolute',
      right: -6,
      bottom: -6,
    },

    secondAvatarSubscriptCompact: {
      position: 'absolute',
      bottom: -4,
      right: -4,
    },

    secondAvatarSubscriptSmallNormal: {
      position: 'absolute',
      bottom: 0,
      right: 0,
    },

    secondAvatarInline: {
      bottom: -3,
      right: -25,
      borderWidth: 3,
      borderRadius: 18,
      borderColor: theme.cardBorder,
      backgroundColor: theme.appBG,
    },

    selectCircle: {
      width: variables.componentSizeSmall,
      height: variables.componentSizeSmall,
      borderColor: theme.border,
      borderWidth: 1,
      borderRadius: variables.componentSizeSmall / 2,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.componentBG,
      marginLeft: 8,
    },

    selectionListPressableItemWrapper: {
      alignItems: 'center',
      flexDirection: 'row',
      paddingHorizontal: 16,
      paddingVertical: 16,
      marginHorizontal: 20,
      backgroundColor: theme.highlightBG,
      borderRadius: 8,
    },

    selectionListStickyHeader: {
      backgroundColor: theme.appBG,
    },

    sectionSubtitle: {
      flexDirection: 'row',
      alignItems: 'center',
      ...sizing.mw100,
      ...spacing.mt2,
    },

    sessionDetailsWindowHeader: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      borderTopWidth: 1,
      borderColor: theme.border,
      ...spacing.pt4,
    },

    sessionTypeTooltipWrapper: {
      backgroundColor: theme.tooltipHighlightBG,
    },

    sessionTypeTooltipTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLabel,
      color: theme.tooltipHighlightText,
    },

    sessionTypeTooltipSubtitle: {
      fontSize: variables.fontSizeLabel,
      color: theme.text,
    },

    signUpScreen: {
      backgroundColor: theme.appBG,
      minHeight: '100%',
      flex: 1,
    },

    lhnSuccessText: {
      color: theme.success,
      fontWeight: FontUtils.fontWeight.bold,
    },

    signUpScreenHeroCenter: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      justifyContent: 'center',
      alignItems: 'center',
    },

    signUpScreenGradient: {
      height: '100%',
      width: 540,
      position: 'absolute',
      top: 0,
      left: 0,
    },

    signUpScreenGradientMobile: {
      height: 300,
      width: 800,
      position: 'absolute',
      top: 0,
      left: 0,
    },

    signInBackground: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      minHeight: 700,
    },

    signUpScreenInner: {
      marginLeft: 'auto',
      marginRight: 'auto',
      height: '100%',
      width: '100%',
    },

    signUpScreenContentTopSpacer: {
      maxHeight: 64,
      minHeight: 24,
    },

    signUpScreenContentTopSpacerSmallScreens: {
      maxHeight: 64,
      minHeight: 45,
    },

    signUpScreenLeftContainer: {
      paddingLeft: 40,
      paddingRight: 40,
    },

    signUpScreenLeftContainerWide: {
      maxWidth: variables.sideBarWidth,
    },

    signUpScreenWelcomeFormContainer: {
      maxWidth: CONST.SIGN_IN_FORM_WIDTH,
    },

    signUpScreenWelcomeTextContainer: {
      width: CONST.SIGN_IN_FORM_WIDTH,
    },

    // Third-party sign-in buttons follow the providers' brand guidelines
    // (Apple: black fill, Google: white fill with border), so their colors
    // are fixed and intentionally the same in both themes.
    signInProviderButton: {
      width: '100%',
      height: 48,
      borderRadius: 8,
      justifyContent: 'center',
      alignItems: 'center',
    },

    signInProviderButtonContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },

    signInProviderButtonLabel: {
      fontSize: 17,
      fontWeight: '600',
    },

    appleSignInButton: {
      backgroundColor: '#000000',
    },

    appleSignInButtonLabel: {
      color: '#FFFFFF',
    },

    googleSignInButton: {
      backgroundColor: '#FFFFFF',
      borderWidth: 1,
      borderColor: '#DADCE0',
    },

    googleSignInButtonLabel: {
      color: '#1F1F1F',
    },

    changeSignUpScreenLinkContainer: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      ...wordBreak.breakWord,
    },

    optionAlternateText: {
      minHeight: variables.alternateTextHeight,
      lineHeight: variables.lineHeightXLarge,
    },

    optionsListSectionHeader: {
      marginTop: 8,
      marginBottom: 4,
    },

    optionSelectCircle: {
      borderRadius: variables.componentSizeSmall / 2 + 1,
      padding: 1,
    },

    optionRow: {
      minHeight: variables.optionRowHeight,
      paddingTop: 12,
      paddingBottom: 12,
    },

    optionRowSelected: {
      backgroundColor: theme.activeComponentBG,
    },

    optionRowDisabled: {
      color: theme.textSupporting,
    },

    optionRowCompact: {
      height: variables.optionRowHeightCompact,
      paddingTop: 12,
      paddingBottom: 12,
    },

    optionDisplayName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      minHeight: variables.alternateTextHeight,
      lineHeight: variables.lineHeightXLarge,
      ...whiteSpace.noWrap,
    },

    optionDisplayNameCompact: {
      minWidth: 'auto',
      flexBasis: 'auto',
      flexGrow: 0,
      flexShrink: 1,
    },

    sessionDrinksInputContainer: (activeBackground: string | null) =>
      ({
        backgroundColor: activeBackground ?? theme.cardBG,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: variables.borderRadiusSmall,
        width: variables.sessionDrinksInputWindowSize,
        height: variables.sessionDrinksInputWindowSize,
      }) satisfies ViewStyle,

    shortTermsBorder: {
      borderWidth: 1,
      borderColor: theme.border,
      borderRadius: variables.componentBorderRadius,
    },

    shortTermsHorizontalRule: {
      borderBottomWidth: 1,
      borderColor: theme.border,
      ...spacing.mh3,
    },

    shortTermsLargeHorizontalRule: {
      borderWidth: 1,
      borderColor: theme.border,
      ...spacing.mh3,
    },

    shortTermsRow: {
      flexDirection: 'row',
      padding: 12,
    },

    sidebarFooter: {
      display: 'flex',
      justifyContent: 'center',
      width: '100%',
      paddingLeft: 20,
    },

    sidebarLink: {
      textDecorationLine: 'none',
    },

    sidebarLinkLHN: {
      textDecorationLine: 'none',
      marginLeft: 12,
      marginRight: 12,
      borderRadius: 8,
    },

    sidebarLinkInner: {
      alignItems: 'center',
      flexDirection: 'row',
      paddingLeft: 20,
      paddingRight: 20,
    },

    sidebarLinkInnerLHN: {
      alignItems: 'center',
      flexDirection: 'row',
      paddingLeft: 8,
      paddingRight: 8,
      marginHorizontal: 12,
      borderRadius: variables.componentBorderRadiusNormal,
    },

    sidebarLinkText: {
      color: theme.textSupporting,
      fontSize: variables.fontSizeNormal,
      textDecorationLine: 'none',
      overflow: 'hidden',
    },

    sidebarLinkHover: {
      backgroundColor: theme.sidebarHover,
    },

    sidebarLinkHoverLHN: {
      backgroundColor: theme.highlightBG,
    },

    sidebarLinkActive: {
      backgroundColor: theme.buttonHoveredBG,
      textDecorationLine: 'none',
    },

    sidebarLinkActiveLHN: {
      backgroundColor: theme.highlightBG,
      textDecorationLine: 'none',
    },

    sidebarLinkTextBold: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.heading,
    },

    sidebarLinkActiveText: {
      color: theme.textSupporting,
      fontSize: variables.fontSizeNormal,
      textDecorationLine: 'none',
      overflow: 'hidden',
    },

    splashScreenHider: {
      backgroundColor: theme.splashBG,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 20,
    },

    settingValueButton: {
      backgroundColor: theme.buttonDefaultBG,
      borderRadius: variables.componentBorderRadiusNormal,
      minWidth: variables.componentSizeNormal,
    },

    statItemText: {
      fontSize: variables.fontSizeXXXXLarge,
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      textAlign: 'center',
      color: theme.appColor,
    },

    statItemLabelText: {
      fontSize: variables.fontSizeNormal,
      textAlign: 'center',
      width: variables.statItemTextMaxWidth,
      flexWrap: 'wrap',
    },

    subscriptIcon: {
      position: 'absolute',
      bottom: -4,
      right: -4,
      width: 20,
      height: 20,
      backgroundColor: theme.buttonDefaultBG,
    },

    successIndicator: {
      position: 'absolute',
      width: variables.successIndicatorSize,
      height: variables.successIndicatorSize,
      borderRadius: variables.successIndicatorSize,
      right: 12,
      top:
        variables.contentHeaderHeight / 2 - variables.successIndicatorSize / 2,
      zIndex: 10,
    },

    editProfileIndicator: {
      position: 'absolute',
      width: variables.successIndicatorSize,
      height: variables.successIndicatorSize,
      borderRadius: variables.successIndicatorSize,
      right: 8,
      top: 0,
      zIndex: 10,
    },

    textLabel: {
      color: theme.text,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    textLabelError: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeLabel,
      color: theme.textError,
    },

    switchTrack: {
      width: 50,
      height: 28,
      justifyContent: 'center',
      borderRadius: 20,
      padding: 15,
      backgroundColor: theme.success,
    },

    switchInactive: {
      backgroundColor: theme.icon,
    },

    switchThumb: {
      width: 22,
      height: 22,
      borderRadius: 11,
      position: 'absolute',
      left: 4,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.appBG,
    },

    switchThumbTransformation: (translateX: AnimatableNumericValue) =>
      ({
        transform: [{translateX}],
      }) satisfies ViewStyle,

    furtherDetailsText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeSmall,
      color: theme.textSupporting,
    },

    toggleSwitchLockIcon: {
      width: variables.iconSizeExtraSmall,
      height: variables.iconSizeExtraSmall,
    },

    lh14: {
      lineHeight: variables.lineHeightSmall,
    },

    lh16: {
      lineHeight: 16,
    },

    lh20: {
      lineHeight: 20,
    },

    mutedTextLabel: {
      color: theme.textSupporting,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    textSmall: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeSmall,
    },

    textMicro: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeSmall,
      lineHeight: variables.lineHeightSmall,
    },

    textMicroBold: {
      color: theme.text,
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeSmall,
      lineHeight: variables.lineHeightSmall,
    },

    textMicroSupporting: {
      color: theme.textSupporting,
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeSmall,
      lineHeight: variables.lineHeightSmall,
    },

    textExtraSmallSupporting: {
      color: theme.textSupporting,
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeExtraSmall,
    },

    textPlainColor: {
      color: theme.text,
    },

    textNormal: {
      fontSize: variables.fontSizeNormal,
    },

    textNormalThemeText: {
      color: theme.text,
      fontSize: variables.fontSizeNormal,
    },

    textLarge: {
      fontSize: variables.fontSizeLarge,
    },

    textXLarge: {
      fontSize: variables.fontSizeXLarge,
    },

    textXXLarge: {
      fontSize: variables.fontSizeXXLarge,
    },

    textXXXLarge: {
      fontSize: variables.fontSizeXXXLarge,
    },

    textXXXXLarge: {
      fontSize: variables.fontSizeXXXXLarge,
    },

    textSuccess: {
      color: theme.success,
    },

    textHero: {
      fontSize: variables.fontSizeHero,
      ...FontUtils.fontFamily.platform.EXP_NEW_KANSAS_MEDIUM,
      lineHeight: variables.lineHeightHero,
    },

    textStrong: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
    },

    textDanger: {
      color: theme.danger,
    },

    textSupporting: {
      color: theme.textSupporting,
    },

    textBold: {
      fontWeight: FontUtils.fontWeight.bold,
    },

    baseTextInput: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightXLarge,
      color: theme.text,
      paddingTop: 23,
      paddingBottom: 8,
      paddingLeft: 0,
      borderWidth: 0,
    },

    textAppColor: {
      color: theme.appColor,
    },

    textInputDesktop: addOutlineWidth(theme, {}, 0),

    textInputIconContainer: {
      paddingHorizontal: 11,
      justifyContent: 'center',
      margin: 1,
    },

    textInputLeftIconContainer: {
      justifyContent: 'center',
      paddingRight: 8,
    },

    secureInput: {
      borderTopRightRadius: 0,
      borderBottomRightRadius: 0,
    },

    textInput: {
      backgroundColor: 'transparent',
      borderRadius: variables.componentBorderRadiusNormal,
      height: variables.inputComponentSizeNormal,
      borderColor: theme.border,
      borderWidth: 1,
      color: theme.text,
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeNormal,
      paddingLeft: 12,
      paddingRight: 12,
      paddingTop: 10,
      paddingBottom: 10,
      verticalAlign: 'middle',
    },

    textInputPrefixWrapper: {
      position: 'absolute',
      left: 0,
      top: 0,
      height: variables.inputHeight,
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: 23,
      paddingBottom: 8,
    },

    textInputSuffixWrapper: {
      position: 'absolute',
      right: 0,
      top: 0,
      height: variables.inputHeight,
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: 23,
      paddingBottom: 8,
    },

    textInputPrefix: {
      color: theme.text,
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeNormal,
      verticalAlign: 'middle',
    },

    textInputSuffix: {
      color: theme.text,
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeNormal,
      verticalAlign: 'middle',
    },

    // Be extremely careful when editing the compose styles, as it is easy to introduce regressions.
    textInputCompose: addOutlineWidth(
      theme,
      {
        backgroundColor: theme.componentBG,
        borderColor: theme.border,
        color: theme.text,
        ...FontUtils.fontFamily.platform.SYSTEM,
        fontSize: variables.fontSizeNormal,
        borderWidth: 0,
        height: 'auto',
        lineHeight: variables.lineHeightXLarge,
        ...overflow,

        // On Android, multiline TextInput with height: 'auto' will show extra padding unless they are configured with
        // paddingVertical: 0, alignSelf: 'center', and verticalAlign: 'middle'

        paddingHorizontal: variables.avatarChatSpacing,
        paddingTop: 0,
        paddingBottom: 0,
        alignSelf: 'center',
        verticalAlign: 'middle',
      },
      0,
    ),

    textInputContainer: {
      flex: 1,
      justifyContent: 'center',
      height: '100%',
      backgroundColor: 'transparent',
      borderBottomWidth: 2,
      borderColor: theme.border,
      overflow: 'hidden',
    },

    textInputFullCompose: {
      alignSelf: 'stretch',
      flex: 1,
      maxHeight: '100%',
      verticalAlign: 'top',
    },

    textInputCollapseCompose: {
      maxHeight: '100%',
      flex: 4,
    },

    // composer padding should not be modified unless thoroughly tested against the cases in this PR: #12669
    textInputComposeSpacing: {
      paddingVertical: 5,
      ...flex.flexRow,
      flex: 1,
    },

    textInputComposeBorder: {
      borderLeftWidth: 1,
      borderColor: theme.border,
    },

    textInputMultiline: {
      scrollPadding: '23px 0 0 0',
    },

    textInputMultilineContainer: {
      paddingTop: 23,
    },

    textInputAndIconContainer: {
      flex: 1,
      height: '100%',
      zIndex: -1,
      flexDirection: 'row',
    },

    textInputLabel: {
      position: 'absolute',
      left: 0,
      top: 0,
      fontSize: variables.fontSizeNormal,
      color: theme.textSupporting,
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      width: '100%',
      zIndex: 1,
    },

    textInputLabelBackground: {
      position: 'absolute',
      top: 0,
      width: '100%',
      height: 23,
      backgroundColor: theme.componentBG,
    },

    textInputLabelDesktop: {
      transformOrigin: 'left center',
    },

    textInputLabelTransformation: (
      translateY: AnimatableNumericValue,
      translateX: AnimatableNumericValue,
      scale: AnimatableNumericValue,
    ) =>
      ({
        transform: [{translateY}, {translateX}, {scale}],
      }) satisfies TextStyle,

    textAlignCenter: {
      textAlign: 'center',
    },

    textInputDisabled: {
      // Adding disabled color theme to indicate user that the field is not editable.
      backgroundColor: theme.highlightBG,
      borderBottomWidth: 2,
      borderColor: theme.borderLighter,
      // Adding browser specefic style to bring consistency between Safari and other platforms.
      // Applying the Webkit styles only to browsers as it is not available in native.
      ...(Browser.getBrowser()
        ? {
            WebkitTextFillColor: theme.textSupporting,
            WebkitOpacity: 1,
          }
        : {}),
      color: theme.textSupporting,
    },

    textAlignRight: {
      textAlign: 'right',
    },

    textAlignLeft: {
      textAlign: 'left',
    },

    textHeadline: {
      ...headlineFont,
      ...whiteSpace.preWrap,
      color: theme.heading,
      fontSize: variables.fontSizeXLarge,
      lineHeight: variables.lineHeightXXXLarge,
    },

    textHeadlineH2: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      ...whiteSpace.preWrap,
      color: theme.heading,
      fontSize: variables.fontSizeh2,
      lineHeight: variables.lineHeightSizeh2,
    },

    textHeadlineH1: {
      ...headlineFont,
      ...whiteSpace.preWrap,
      color: theme.heading,
      fontSize: variables.fontSizeXLarge,
      lineHeight: variables.lineHeightSizeh1,
    },

    textHeadlineXXXLarge: {
      ...headlineFont,
      ...whiteSpace.preWrap,
      color: theme.heading,
      fontSize: variables.fontSizeXXXLarge,
    },

    textLabelSupporting: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeLabel,
      color: theme.textSupporting,
    },

    textLabelSupportingEmptyValue: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeNormal,
      color: theme.textSupporting,
    },

    textLabelSupportingNormal: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeLabel,
      color: theme.textSupporting,
    },

    textLoading: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLarge,
      color: theme.text,
    },

    textWhite: {
      color: theme.textLight,
    },

    textBlack: {
      color: theme.textDark,
    },

    textBlue: {
      color: theme.link,
    },

    textHomeScreenNoSessions: {
      color: theme.text,
      fontSize: variables.fontSizeNormal,
      textAlign: 'center',
      ...spacing.mt5,
      ...sizing.mw75,
    },

    textVersion: {
      color: theme.textMutedReversed,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightNormal,
      ...FontUtils.fontFamily.platform.MONOSPACE,
    },

    timePickerInput: {
      fontSize: 69,
      minWidth: 56,
      alignSelf: 'center',
    },
    timePickerWidth100: {
      width: 100,
    },
    timePickerHeight100: {
      height: 100,
    },
    timePickerSemiDot: {
      fontSize: 69,
      height: 84,
      alignSelf: 'center',
    },
    timePickerSwitcherContainer: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'center',
    },

    touchableButtonImage: {
      alignItems: 'center',
      height: variables.componentSizeNormal,
      justifyContent: 'center',
      width: variables.componentSizeNormal,
    },

    uploadFinishedIcon: {
      backgroundColor: theme.success,
      width: variables.iconSizeXLarge,
      height: variables.iconSizeXLarge,
      borderRadius: variables.componentBorderRadiusXLarge,
      alignSelf: 'center',
      ...spacing.p1,
    },

    userOverviewContainer: {
      flexDirection: 'row',
      ...sizing.mw100,
      ...spacing.p2,
      ...spacing.ph3,
    },

    userOverviewLeftContent: {
      flex: 1,
      flexGrow: 1,
      flexDirection: 'row',
      justifyContent: 'flex-start',
      alignItems: 'center',
      ...sizing.h100,
    },

    verticalAlignTop: {
      verticalAlign: 'top',
    },

    visuallyHidden: {
      ...visibility.hidden,
      overflow: 'hidden',
      width: 0,
      height: 0,
    },

    visibilityHidden: {
      ...visibility.hidden,
    },

    webViewStyles: webViewStyles(theme),

    label: {
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    // Supporter paywall (SupportKirokuScreen)
    supporterHeroBadge: {
      width: variables.avatarSizeXLarge,
      height: variables.avatarSizeXLarge,
      borderRadius: variables.avatarSizeXLarge / 2,
      backgroundColor: theme.success,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'center',
    },

    supporterTitle: {
      ...headlineFont,
      color: theme.heading,
      fontSize: variables.fontSizeXXLarge,
      lineHeight: variables.lineHeightSizeh1,
      textAlign: 'center',
    },

    supporterSubtitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightNormal,
      textAlign: 'center',
    },

    supporterFeatureIconContainer: {
      width: variables.iconSizeExtraLarge,
      height: variables.iconSizeExtraLarge,
      borderRadius: variables.componentBorderRadiusNormal,
      backgroundColor: theme.cardBG,
      alignItems: 'center',
      justifyContent: 'center',
    },

    supporterPlanCard: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 2,
      borderColor: theme.border,
      borderRadius: variables.componentBorderRadiusLarge,
      backgroundColor: theme.cardBG,
      paddingVertical: 16,
      paddingHorizontal: 16,
    },

    supporterPlanCardSelected: {
      borderColor: theme.success,
    },

    supporterPlanRadioOuter: {
      width: variables.iconSizeNormal,
      height: variables.iconSizeNormal,
      borderRadius: variables.iconSizeNormal / 2,
      borderWidth: 2,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },

    supporterPlanRadioOuterSelected: {
      borderColor: theme.success,
    },

    supporterPlanRadioInner: {
      width: variables.iconSizeNormal / 2,
      height: variables.iconSizeNormal / 2,
      borderRadius: variables.iconSizeNormal / 4,
      backgroundColor: theme.success,
    },

    // "Best value" and hero tags reuse the shared <Badge> component; these only
    // adjust its defaults — reset the built-in left margin, fix on-brand text
    // contrast, and anchor the floating best-value tag to the plan card.
    supporterBadgePill: {
      marginLeft: 0,
    },

    supporterBadgePillText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.textOnBrand,
      fontSize: variables.fontSizeSmall,
      textTransform: 'uppercase',
    },

    supporterBestValuePillPosition: {
      position: 'absolute',
      top: -10,
      right: 12,
    },

    supporterStatusChip: {
      alignSelf: 'center',
      backgroundColor: theme.cardBG,
      borderRadius: variables.componentBorderRadiusLarge,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },

    supporterCtaText: {
      color: theme.textOnBrand,
    },

    // Tip jar (SupportKirokuScreen): the "coasters" card. Brand accents use
    // theme.success, the same token the supporter paywall uses for its yellow.
    tipJarCard: {
      backgroundColor: theme.cardBG,
      borderRadius: variables.componentBorderRadiusCard,
      marginHorizontal: variables.sectionMargin,
      marginBottom: 20,
      paddingHorizontal: 20,
      paddingTop: 28,
      paddingBottom: 20,
    },

    tipJarOverline: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.success,
      fontSize: variables.fontSizeSmall,
      lineHeight: variables.lineHeightSmall,
      letterSpacing: 1.5,
      textTransform: 'uppercase',
    },

    tipJarTitle: {
      ...headlineFont,
      color: theme.heading,
      fontSize: variables.fontSizeXXLarge,
      lineHeight: variables.lineHeightSizeh1,
    },

    tipJarSubtitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.fontSizeNormalHeight,
      maxWidth: 320,
    },

    // The bar tab shown to anyone who has tipped from this device before.
    tipJarReceipt: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      padding: 16,
      borderRadius: variables.componentBorderRadiusXLarge,
      borderWidth: 2,
      borderColor: theme.success,
      backgroundColor: theme.appBG,
    },

    tipJarReceiptTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.fontSizeNormalHeight,
    },

    tipJarReceiptNote: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    tipJarTierRow: {
      flexDirection: 'row',
      gap: 10,
    },

    tipJarTierCard: {
      // Fills the row so three coasters stay the same height when a tier
      // name wraps on a narrow phone.
      flex: 1,
      alignItems: 'center',
      borderWidth: 2,
      borderColor: theme.border,
      borderRadius: variables.componentBorderRadiusXLarge,
      backgroundColor: theme.appBG,
      paddingVertical: 18,
      paddingHorizontal: 8,
    },

    tipJarTierCardSelected: {
      borderColor: theme.success,
    },

    tipJarTierDisc: {
      width: 48,
      height: 48,
      borderRadius: 24,
      backgroundColor: theme.cardBG,
      alignItems: 'center',
      justifyContent: 'center',
    },

    tipJarTierDiscSelected: {
      backgroundColor: theme.success,
    },

    tipJarTierName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightNormal,
      textAlign: 'center',
      marginTop: 12,
    },

    tipJarTierNameSelected: {
      color: theme.text,
    },

    tipJarTierPrice: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.fontSizeNormalHeight,
      marginTop: 2,
    },

    tipJarPopularPill: {
      position: 'absolute',
      top: -9,
      alignSelf: 'center',
      height: 18,
      justifyContent: 'center',
      paddingHorizontal: 8,
      borderRadius: 9,
      backgroundColor: theme.success,
    },

    tipJarPopularPillText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.textOnBrand,
      fontSize: variables.fontSizeExtraSmall,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
    },

    tipJarCtaText: {
      color: theme.textOnBrand,
    },

    tipJarFinePrint: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    offlineIndicatorContainer: {
      paddingHorizontal: 20,
      paddingVertical: 8,
    },
  }) satisfies Styles;

type ThemeStyles = ReturnType<typeof styles>;

const defaultStyles = styles(defaultTheme);

export default styles;
export {defaultStyles};
export type {
  Styles,
  ThemeStyles,
  StatusBarStyle,
  ColorScheme,
  AnchorPosition,
  AnchorDimensions,
};
