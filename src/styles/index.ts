/* eslint-disable @typescript-eslint/naming-convention */
import type {ValueOf} from 'type-fest';
import lodashClamp from 'lodash/clamp';
import {Platform, StyleSheet} from 'react-native';
import type {
  AnimatableNumericValue,
  Animated,
  ImageStyle,
  TextStyle,
  ViewStyle,
} from 'react-native';
import type {PickerStyle} from 'react-native-picker-select';
import type {MixedStyleDeclaration} from 'react-native-render-html';
import * as Browser from '@libs/Browser';
import CONST from '@src/CONST';
import type {CalendarColors} from '@components/SessionsCalendar/types';
import {defaultTheme} from './theme';
import type {ThemeColors} from './theme/types';
import {shadows} from './theme/colors';
import borders from './utils/borders';
import cursor from './utils/cursor';
import display from './utils/display';
import flex from './utils/flex';
import FontUtils from './utils/FontUtils';
import overflow from './utils/overflow';
import pointerEventsAuto from './utils/pointerEventsAuto';
import pointerEventsBoxNone from './utils/pointerEventsBoxNone';
import pointerEventsNone from './utils/pointerEventsNone';
import positioning from './utils/positioning';
import sizing from './utils/sizing';
import spacing from './utils/spacing';
import addOutlineWidth from './utils/addOutlineWidth';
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

type CustomPickerStyle = PickerStyle & {icon?: ViewStyle};

type OverlayStylesParams = {
  progress: Animated.AnimatedInterpolation<string | number>;
};

type OfflineFeedbackStyle = Record<
  'deleted' | 'pending' | 'default' | 'textContainer' | 'text' | 'errorDot',
  ViewStyle | TextStyle
>;

type StyleObject = ViewStyle | TextStyle | ImageStyle | OfflineFeedbackStyle;

type StyleFunction = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ...args: any[]
) => ViewStyle | TextStyle | ImageStyle | AnchorPosition | CustomPickerStyle;

type StaticStyles = Record<string, StyleObject>;
type DynamicStyles = Record<string, StyleFunction>;
type Styles = Record<string, StyleObject | StyleFunction>;

// The bar of drinks under a session's number (docs/session-feed.md, 8.5)
const SESSION_SCALE_HEIGHT = 6;
const SESSION_SCALE_GAP = 2;

// Between the calendar tiles on the page of Kiroku Plus.
const PLUS_HERO_GAP = 6;

// The date picker. A month spans 4-6 weeks; the grid is pinned to the 6-week
// height so the modal never resizes between months (or when switching to the
// year overview).
const DATE_SELECTOR_DAY_HEIGHT = 45;
const DATE_SELECTOR_WEEKS_HEIGHT = 6 * DATE_SELECTOR_DAY_HEIGHT;
const DATE_SELECTOR_MONTH_HEIGHT = 48;
const DATE_SELECTOR_YEAR_LABEL_HEIGHT = 34;

/** What a comparison of one line lacks to be as high as a target. */
const STATS_SWITCH_ROOM = variables.touchTargetSize - variables.lineHeightLarge;

/** Between a comparison that can be switched and the first card. */
const STATS_SWITCH_GAP = 10;

/** How far the target under a comparison goes on below that. */
const STATS_SWITCH_REACH = STATS_SWITCH_ROOM - STATS_SWITCH_GAP;

// to prevent vertical text offset in Safari for badges, new lineHeight values have been added
const lineHeightBadge: Pick<ViewStyle, 'lineHeight'> = Browser.isSafari()
  ? {lineHeight: variables.lineHeightXSmall}
  : {lineHeight: variables.lineHeightNormal};

const link = (theme: ThemeColors) =>
  ({
    color: theme.link,
    textDecorationColor: theme.link,
    ...FontUtils.fontFamily.platform.EXP_NEUE,
  }) satisfies ViewStyle & MixedStyleDeclaration;

const topTabBarIndicator = (theme: ThemeColors) =>
  ({
    height: 2,
    backgroundColor: theme.success,
  }) satisfies ViewStyle;

const headlineFont = {
  ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
  fontWeight: '700',
} satisfies TextStyle;

const staticStyles = (theme: ThemeColors) =>
  StyleSheet.create({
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

    palettePreviewSwatch: {
      width: 40,
      height: 22,
      borderRadius: 6,
      marginRight: 8,
    },

    paletteBandChip: {
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
      borderRadius: variables.touchTargetSize / 2,
    },

    paletteBandChipSelected: {
      borderWidth: 3,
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
      borderColor: theme.white,
      shadowColor: theme.shadow,
      shadowOpacity: 0.35,
      shadowRadius: 2,
      shadowOffset: {width: 0, height: 1},
      elevation: 2,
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

    accountSettingsSectionTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
    },

    connectedAccountRow: {
      borderWidth: 1,
      borderColor: theme.border,
    },

    appContent: {
      backgroundColor: theme.appBG,
      overflow: 'hidden',
    },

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

    badgeText: {
      color: theme.text,
      fontSize: variables.fontSizeSmall,
      ...lineHeightBadge,
      ...whiteSpace.noWrap,
    },

    bgTransparent: {
      backgroundColor: 'transparent',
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

    borderRadiusSmall: {borderRadius: variables.componentBorderRadiusSmall},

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

    borderBottom: {
      borderBottomWidth: 1,
      borderColor: theme.border,
    },

    borderRight: {
      borderRightWidth: 1,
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

    buttonAddText: {
      color: theme.addPressed,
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

    calendarDayRoot: {
      flex: 1,
      height: DATE_SELECTOR_DAY_HEIGHT,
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

    cardSectionContainer: {
      backgroundColor: theme.cardBG,
      borderRadius: variables.componentBorderRadiusCard,
      width: 'auto',
      textAlign: 'left',
      overflow: 'hidden',
      marginBottom: 20,
      marginHorizontal: variables.sectionMargin,
    },

    cardSectionTitle: {
      fontSize: variables.fontSizeLarge,
      lineHeight: variables.lineHeightXLarge,
    },

    checkboxWithLabelCheckboxStyle: {
      marginLeft: -2,
    },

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

    colorMuted: {
      color: theme.textSupporting,
    },

    createMenuContainer: {
      width: variables.sideBarWidth - 40,
      paddingVertical: variables.componentBorderRadiusLarge,
    },

    createMenuHeaderText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeLabel,
      color: theme.textSupporting,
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
      backgroundColor: theme.black,
    },

    zIndex1: {
      zIndex: 1,
    },

    promptModalContainer: {
      flex: 1,
      boxShadow: 'none',
    },

    fullScreenModalContainer: {
      borderWidth: 0,
    },

    termsReConsentModalContainer: {
      boxShadow: 'none',
      borderRadius: 16,
      paddingBottom: 20,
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

    avatarSmall: {
      height: variables.avatarSizeSmall,
      width: variables.avatarSizeSmall,
      borderRadius: variables.avatarSizeSmall / 2,
    },

    avatarSmallNormal: {
      height: variables.avatarSizeSmallNormal,
      width: variables.avatarSizeSmallNormal,
      borderRadius: variables.avatarSizeSmallNormal / 2,
    },

    avatarSmaller: {
      height: variables.avatarSizeSmaller,
      width: variables.avatarSizeSmaller,
      borderRadius: variables.avatarSizeSmaller / 2,
    },

    avatarSubscript: {
      height: variables.avatarSizeSubscript,
      width: variables.avatarSizeSubscript,
      borderRadius: variables.avatarSizeSubscript / 2,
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

    flipUpsideDown: {
      transform: [{rotate: '180deg'}],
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
      boxShadow: shadows.floatingActionButtonRim,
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
      boxShadow: shadows.floatingActionButtonRim,
    },

    // Fades in over the yellow while the button is held. It carries the rim
    // too, since it covers the one under it.
    floatingActionButtonPressed: {
      backgroundColor: theme.successPressed,
      borderRadius: variables.floatingActionButtonSize / 2,
      boxShadow: shadows.floatingActionButtonRim,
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

    highlightBG: {
      backgroundColor: theme.highlightBG,
    },

    cardSoftBG: {
      backgroundColor: theme.cardSoftBG,
    },

    skeletonBG: {
      backgroundColor: theme.skeletonBase,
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
      fontSize: variables.headerEnvBadgeFontSize,
      fontWeight: FontUtils.fontWeight.bold,
      lineHeight: undefined,
    },

    invisiblePopover: {
      position: 'absolute',
      opacity: 0,
      left: -9999,
    },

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

    // Written out instead of `flex: 1`, which `sessionNumberDrinksOneLine`
    // couldn't undo: on iOS and Android a `flex` above 0 turns
    // `flexBasis: 'auto'` into 0.
    sessionNumberDrinks: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      marginLeft: 12,
      columnGap: 12,
      rowGap: 4,
    },

    // The drinks on one line however many kinds there are, so that a row of
    // several people's keeps its height (docs/joined-sessions.md, 8.1). As wide
    // as they are, so the text before them gives way first. The room between
    // them is `sessionNumberDrinkGap`, which gives way next, and what is still
    // too wide is cut off on the left instead of lying over the row.
    sessionNumberDrinksOneLine: {
      flexGrow: 0,
      flexShrink: 1,
      flexBasis: 'auto',
      flexWrap: 'nowrap',
      columnGap: 0,
      overflow: 'hidden',
    },

    // Between two kinds on one line: as wide as the gap between wrapped ones,
    // down to a third of it when the line is full. A `width` and not a
    // `flexBasis`, which a browser leaves out when it works out how wide the
    // drinks are: the gaps would then always be at their narrowest there.
    sessionNumberDrinkGap: {
      flexGrow: 0,
      flexShrink: 1,
      width: 12,
      minWidth: 4,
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

    // The bar during a session replay (docs/session-replay.md, 4.4). The blocks
    // lie in `sessionNumberScaleBlocks`, as wide as the bar. Around them is a
    // window that slides in from the left while they are held in place, so it
    // uncovers them. The frame around both cuts off the part of the window
    // that is still outside the bar.
    sessionNumberScaleWindow: {
      flex: 1,
      overflow: 'hidden',
    },

    sessionNumberScaleBlocks: {
      flex: 1,
      flexDirection: 'row',
    },

    // What a replay steps in the number row: it lies over an unseen copy of
    // the settled one, which holds its place, and may be wider than it.
    sessionNumberStepped: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: 0,
    },

    // The room after a stepping number, where the words go. They are the
    // second thing in a wrapping line whose first is as high as the row, so
    // words that don't fit go under it, out of sight: they give way to the
    // drink counts and never lie over them.
    sessionNumberSteppedWords: {
      flex: 1,
      minWidth: 0,
      alignSelf: 'stretch',
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      overflow: 'hidden',
    },

    sessionNumberSteppedWordsLine: {
      height: '100%',
    },

    // The line of a timed night (docs/session-replay.md, 8.3): the drinks
    // standing on it, the levels in it and the whole hours under it.
    sessionNightLine: {
      height: variables.sessionNightLineHeight,
    },

    sessionNightTrack: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: variables.sessionNightLevelTop,
      height: variables.sessionNightLevelHeight,
      borderRadius: variables.sessionNightLevelHeight / 2,
      overflow: 'hidden',
      backgroundColor: theme.border,
    },

    sessionNightHour: {
      position: 'absolute',
      top: variables.sessionNightLevelTop + variables.sessionNightLevelHeight,
      width: 48,
      marginLeft: -24,
      alignItems: 'center',
    },

    sessionNightHourTick: {
      width: 1,
      height: 4,
      backgroundColor: theme.border,
    },

    sessionNightHourText: {
      marginTop: 3,
      fontSize: variables.sessionNightFontSize,
      lineHeight: variables.sessionNightTextLineHeight,
      fontVariant: ['tabular-nums'],
      textAlign: 'center',
      color: theme.icon,
    },

    // A mark's place comes from `sessionNightLeft`, its middle on the line.
    sessionNightMark: {
      position: 'absolute',
      top: variables.sessionNightMarkTop,
      width: variables.sessionNightMarkSize,
      height: variables.sessionNightMarkSize,
      marginLeft: -variables.sessionNightMarkSize / 2,
    },

    // How many drinks a mark stands for, up and to the right of its icon.
    sessionNightCount: {
      position: 'absolute',
      left:
        variables.sessionNightMarkSize / 2 + variables.sessionNightCountOffset,
      top: -variables.sessionNightMarkTop,
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.sessionNightFontSize,
      lineHeight: variables.sessionNightTextLineHeight,
      fontVariant: ['tabular-nums'],
      color: theme.text,
    },

    // The photos of the night, in a row of their own over the marks. A line
    // without photos has no such row, and is as high as it always was.
    sessionNightTiles: {
      height: variables.sessionNightTilesHeight,
    },

    // One photo at its time. The ring round it has the card's own colour, so
    // it shows only where one photo lies over another, and keeps them apart.
    sessionNightTile: {
      position: 'absolute',
      top: 0,
      width:
        variables.sessionNightTileSize + 2 * variables.sessionNightTileRing,
      height:
        variables.sessionNightTileSize + 2 * variables.sessionNightTileRing,
      marginLeft: -(
        variables.sessionNightTileSize / 2 +
        variables.sessionNightTileRing
      ),
      padding: variables.sessionNightTileRing,
      borderRadius:
        variables.sessionNightTileRadius + variables.sessionNightTileRing,
      backgroundColor: theme.cardBG,
    },

    sessionNightTileImage: {
      flex: 1,
      borderRadius: variables.sessionNightTileRadius,
      overflow: 'hidden',
    },

    // What a play moves along the line, from the marks down to the hours.
    sessionNightMarker: {
      position: 'absolute',
      left: 0,
      top: 2,
      width: 2,
      height:
        variables.sessionNightLevelTop + variables.sessionNightLevelHeight + 2,
      marginLeft: -1,
      borderRadius: 1,
      backgroundColor: theme.text,
    },

    // One session in the Home feed (docs/session-feed.md, 8.3). Everything is
    // clipped to the card, because a photo and the scale run to its edges.
    sessionFeedCard: {
      marginBottom: 12,
      borderRadius: 12,
      overflow: 'hidden',
      backgroundColor: theme.cardBG,
    },

    // Over a card that has just arrived in the feed. It lies in the card's row,
    // so it repeats the row's padding at the sides and the card's own shape.
    sessionFeedArrivalHighlight: {
      position: 'absolute',
      top: 0,
      right: 16,
      bottom: 12,
      left: 16,
      borderRadius: 12,
      backgroundColor: theme.appColor,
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
      paddingRight: variables.touchTargetSize,
    },

    // With nothing between the two rows, the number comes a little closer.
    sessionFeedNumber: {
      paddingTop: 6,
    },

    sessionFeedMenuButton: {
      position: 'absolute',
      top: 10,
      right: 0,
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // The owner's name with the coin of Kiroku Plus. The name gives way.
    sessionFeedName: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      gap: 5,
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

    textOnPhoto: {
      color: theme.white,
    },

    // Three fit a phone row with the row's own gaps.
    sessionPhotoTile: {
      width: 104,
      height: 104,
      borderRadius: 10,
    },

    sessionPhotoTileImage: {
      width: 104,
      height: 104,
    },

    sessionPhotoTileFailed: {
      borderWidth: 2,
      borderColor: theme.danger,
    },

    sessionPhotoTileAction: {
      right: 0,
      bottom: 0,
      borderTopLeftRadius: 10,
    },

    // How far an uploading photo fades toward the background.
    sessionPhotoUploadScrim: {
      opacity: 0.55,
    },

    sessionPhotoUploadProgressTrack: {
      left: 0,
      right: 0,
      bottom: 0,
      height: 4,
      backgroundColor: theme.border,
    },

    sessionPhotoUploadProgressFill: {
      height: 4,
      backgroundColor: theme.success,
    },

    sessionPhotoUploadDiscard: {
      top: 0,
      right: 0,
      borderBottomLeftRadius: 10,
    },

    // The shade reaches this far above the number row, from the photo's bottom.
    // The first photo's image, which a play without photos stepping in draws
    // a little larger at its start. It grows from a little above its middle,
    // where faces are.
    sessionPagePhotoZoom: {
      flex: 1,
      transformOrigin: '50% 40%',
    },

    sessionPagePhotosShade: {
      left: 0,
      right: 0,
      bottom: 0,
      paddingTop: 72,
    },

    sessionPagePhotosBack: {
      left: 8,
    },

    sessionPagePhotosCount: {
      right: 16,
      paddingHorizontal: 10,
      borderRadius: 12,
    },

    sessionPageScale: {
      marginTop: 10,
    },

    // The gap under the top of a session page, before what the page goes on
    // with: a friend's drinks, the cards of your own.
    sessionPageTopGap: {
      height: 20,
    },

    friendSessionReportRow: {
      minHeight: 52,
      borderRadius: variables.componentBorderRadiusCard,
      backgroundColor: theme.cardBG,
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

    // Sessions had together, as one card (docs/joined-sessions.md, 8.1). The
    // faces lie over each other in rings of the card's colour. The ring of the
    // first one reaches into the card's inset, so its photo lines up with the
    // rest of the card.
    joinedFeedFaces: {
      flexDirection: 'row',
      margin: -2,
    },

    joinedFeedFace: {
      borderWidth: 2,
      borderRadius: variables.avatarSizeSmallNormal / 2 + 2,
      borderColor: theme.cardBG,
      backgroundColor: theme.cardBG,
    },

    // Over the photo before it by 10, and over the two rings between them.
    joinedFeedFaceOver: {
      marginLeft: -14,
    },

    // One person of the card: a row of its own, and their strip under it.
    joinedFeedRow: {
      paddingTop: 10,
    },

    joinedFeedRowContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 48,
      paddingHorizontal: 12,
    },

    joinedFeedUnits: {
      color: theme.text,
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.joinedFeedUnitsFontSize,
      lineHeight: variables.joinedFeedUnitsLineHeight,
      fontVariant: ['tabular-nums'],
    },

    // The way to everybody a card has no row for.
    joinedFeedMore: {
      height: variables.touchTargetSize,
      paddingHorizontal: 12,
      justifyContent: 'center',
    },

    // What lies at the bottom of the photos: whose the one on screen is on the
    // left, and the dots in the middle. The sides are as wide as each other, so
    // a long name gives way before it reaches the dots.
    joinedFeedPhotoFooter: {
      position: 'absolute',
      left: 12,
      right: 12,
      bottom: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },

    joinedFeedPhotoFooterSide: {
      flex: 1,
      flexDirection: 'row',
    },

    // The dots without the shade they have over a number.
    joinedFeedPhotoDots: {
      height: 24,
      marginBottom: 0,
      paddingHorizontal: 10,
      borderRadius: 12,
    },

    // Whose photo it is.
    joinedFeedPhotoOwner: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      gap: 6,
      height: 24,
      paddingLeft: 2,
      paddingRight: 10,
      borderRadius: 12,
    },

    // A number that may be an old one, and the strip under it.
    joinedOldUnits: {
      color: theme.icon,
    },

    joinedOldScale: {
      opacity: 0.45,
    },

    // Everybody's sessions on one card (docs/joined-sessions.md, 8.2): the rows
    // of a joint card, with room for "..." on their right.
    joinedPageRowContent: {
      paddingRight: variables.touchTargetSize,
    },

    joinedPageMenuButton: {
      top: 6,
    },

    // Who was there without a session to show.
    joinedPageOthers: {
      paddingTop: 12,
      paddingBottom: 6,
    },

    joinedPageOthersTitle: {
      paddingBottom: 2,
      paddingHorizontal: 12,
    },

    joinedPageOther: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      minHeight: variables.touchTargetSize,
      paddingHorizontal: 12,
    },

    joinedPageOtherPerson: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      gap: 12,
    },

    // Where they stand goes under a name that needs the room.
    joinedPageOtherWords: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      flexShrink: 1,
      columnGap: 12,
    },

    // Between the line under the calendar and the first card.
    sessionFeedGap: {
      height: 16,
    },

    // Over the content that takes its place, while it fades out.
    skeletonHandoverFading: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },

    // Level with the start button on the other side, and never as far as it.
    sessionFeedFloatingButtonContainer: {
      position: 'absolute',
      left: 20,
      right: 20 + variables.floatingActionButtonSize + 12,
      flexDirection: 'row',
    },

    // Beside the button the list stays touchable, and all of it once the button
    // has faded out. Two created styles, and not on an animated view: on web only
    // a class can say box-none.
    sessionFeedFloatingButtonShown: {
      pointerEvents: 'box-none',
    },

    sessionFeedFloatingButtonHidden: {
      pointerEvents: 'none',
    },

    sessionFeedNewButton: {
      paddingLeft: 8,
      paddingRight: 14,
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
      height: variables.touchTargetSize,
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

    // Home's row of people the user may know (docs/friend-suggestions.md, 5).
    // It's as wide as the screen and starts at Home's 16.
    friendSuggestionsSection: {
      marginTop: 16,
      marginHorizontal: -16,
    },

    friendSuggestionsHeading: {
      minHeight: variables.touchTargetSize,
      flexDirection: 'row',
      alignItems: 'center',
      // Ends where the cards of the feed do, so its dots are in line with theirs.
      paddingHorizontal: 16,
    },

    friendSuggestionsTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flex: 1,
      color: theme.text,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightXLarge,
    },

    friendSuggestionsArrow: {
      width: 32,
      height: variables.touchTargetSize,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // Stretched, so all the cards are as tall as the tallest.
    friendSuggestionsCards: {
      alignItems: 'stretch',
      gap: variables.friendSuggestionsCardGap,
      paddingHorizontal: 16,
      paddingBottom: 12,
    },

    friendSuggestionsCard: {
      flexGrow: 1,
      width: variables.friendSuggestionsCardWidth,
      borderRadius: 12,
      backgroundColor: theme.cardBG,
    },

    friendSuggestionsPerson: {
      flexGrow: 1,
      alignItems: 'center',
      paddingTop: 16,
      paddingHorizontal: 12,
    },

    friendSuggestionsPhoto: {
      width: variables.friendSuggestionsPhotoSize,
      height: variables.friendSuggestionsPhotoSize,
      borderRadius: variables.friendSuggestionsPhotoSize / 2,
      marginBottom: 8,
    },

    // In the photo's place on the last card.
    friendSuggestionsSearchIcon: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.buttonDefaultBG,
    },

    // At the bottom of every card, however much text is above it.
    friendSuggestionsAction: {
      paddingTop: 12,
      paddingHorizontal: 12,
      paddingBottom: 12,
    },

    // "Request sent", as tall as the button it replaces.
    friendSuggestionsSent: {
      minHeight: variables.componentSizeSmall,
      alignItems: 'center',
      justifyContent: 'center',
    },

    friendSuggestionsDismiss: {
      position: 'absolute',
      top: 0,
      right: 0,
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // "Request sent" on a profile, as tall as the button it replaces.
    addFriendSent: {
      minHeight: variables.componentSizeNormal,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // The two answers to "who sees your new sessions?" (docs/session-feed.md,
    // 8.10): the one-time screen before the feed and Settings > Privacy.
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

    // The outline of the chosen answer and its ring.
    sessionVisibilityChoiceChosen: {
      borderColor: theme.text,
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
      boxShadow: shadows.feedIntroPreview,
      transform: [{scale: 0.6}],
      transformOrigin: 'top center',
    },

    feedIntroText: {
      color: theme.textSupporting,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightXLarge,
    },

    // The screen of a big release (docs/whats-new.md, 8.1): "New in 1.0.8", and
    // the last of what scrolls, which fades out while there's more below.
    whatsNewVersion: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.icon,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    whatsNewFade: {
      position: 'absolute',
      right: 0,
      bottom: 0,
      left: 0,
      height: 40,
    },

    // Its picture (8.2): what's drawn is 343 wide and shown at 60%, on a sheet
    // of the screen's colour that the band's lower edge cuts off. Only what's
    // drawn is scaled, so the sheet's own sizes are as they look.
    whatsNewPicture: {
      height: 238,
      overflow: 'hidden',
      alignItems: 'center',
      backgroundColor: theme.cardBG,
    },

    whatsNewPictureSheet: {
      width: 343 * 0.6 + 2 * 12,
      height: 238,
      marginTop: 20,
      paddingTop: 12,
      paddingHorizontal: 12,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      backgroundColor: theme.appBG,
    },

    whatsNewPictureContent: {
      width: 343,
      transform: [{scale: 0.6}],
      transformOrigin: 'top left',
    },

    // A release's notes, line by line (docs/whats-new.md, 8.1).
    releaseNotesItems: {
      gap: 14,
    },

    // One version on the page with all of them (8.3).
    releaseNotesCard: {
      padding: 16,
      borderRadius: 16,
      backgroundColor: theme.cardBG,
    },

    releaseNotesCardHeadline: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      marginTop: 6,
      marginBottom: 16,
      color: theme.heading,
      fontSize: variables.fontSizeLarge,
      lineHeight: variables.releaseNotesCardHeadlineLineHeight,
    },

    // Our own ads for Kiroku Plus (docs/premium.md, 9.4). The one on Home, in
    // the tip jar card's place.
    plusHomeCard: {
      marginTop: 8,
      marginBottom: 4,
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: theme.cardBG,
    },

    plusHomeCardRow: {
      flexDirection: 'row',
      gap: 8,
      paddingLeft: 16,
    },

    plusHomeCardWords: {
      flex: 1,
      paddingVertical: 14,
    },

    plusHomeCardLabel: {
      marginBottom: 2,
      color: theme.textSupporting,
      fontSize: variables.fontSizePlusAdLabel,
      lineHeight: variables.lineHeightNormal,
    },

    plusAdTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.heading,
      fontSize: variables.fontSizeLarge,
      lineHeight: variables.lineHeightPlusAdTitle,
    },

    plusHomeCardText: {
      marginTop: 6,
      marginBottom: 12,
      color: theme.textSupporting,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    plusHomeCardButton: {
      alignSelf: 'flex-start',
      paddingHorizontal: 18,
    },

    // The picture is as high as the card and reaches its edges, which cut it.
    plusHomeCardPicture: {
      width: 112,
    },

    plusHomeCardTiles: {
      position: 'absolute',
      top: 49,
      left: 6,
      transform: [{rotate: '-8deg'}],
    },

    plusHomeCardCoin: {
      position: 'absolute',
      top: 53,
      left: 10,
      transform: [{rotate: '10deg'}],
    },

    // Over the picture, so it brings a ground of its own.
    plusHomeCardClose: {
      position: 'absolute',
      top: 0,
      right: 0,
    },

    plusHomeCardCloseDisc: {
      width: 28,
      height: 28,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.cardBG,
    },

    // A photo in an ad's picture: no real one, a drink on a plain ground.
    plusAdPhoto: {
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // The one in the feed. The rest of it is the feed's own card.
    plusFeedCardWords: {
      paddingTop: 8,
      paddingHorizontal: 12,
      paddingBottom: 14,
      gap: 12,
    },

    plusFeedCardText: {
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightXLarge,
    },

    plusFeedCardButton: {
      minHeight: variables.touchTargetSize,
    },

    // The one over Home, yellow in both themes.
    // Over all the screens, and nothing of the page shows outside of it while it
    // slides.
    plusPageLayer: {
      ...StyleSheet.absoluteFillObject,
      overflow: 'hidden',
    },

    plusPage: {
      flex: 1,
      width: '100%',
      alignSelf: 'center',
      backgroundColor: theme.appColor,
    },

    plusPageBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 14,
      paddingLeft: 24,
      paddingRight: 12,
    },

    plusPageLabel: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.textOnBrand,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightXLarge,
    },

    plusPageClose: {
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
      borderRadius: variables.touchTargetSize / 2,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // The words end the page, whatever is above them.
    plusPageContent: {
      flexGrow: 1,
      paddingBottom: 24,
    },

    // What's left over the words belongs to the picture, a third of the spare
    // room above it and the rest below.
    plusPagePictureRoom: {
      flexGrow: 1,
      flexBasis: 0,
      alignItems: 'center',
    },

    plusPageCard: {
      position: 'absolute',
      top: 22,
      alignSelf: 'center',
      padding: 20,
      borderRadius: 28,
      backgroundColor: theme.photoScrim,
      boxShadow: shadows.toast,
      transform: [{rotate: '-7deg'}],
    },

    plusPageCoin: {
      position: 'absolute',
      top: 208,
      right: 34,
      transform: [{rotate: '10deg'}],
    },

    plusPageWords: {
      paddingHorizontal: 24,
      gap: 12,
    },

    plusPageTitle: {
      ...headlineFont,
      color: theme.textOnBrand,
      fontSize: variables.fontSizeHero,
      lineHeight: variables.lineHeightHero,
    },

    plusPageText: {
      color: theme.textOnBrand,
      fontSize: variables.fontSizeLarge,
      lineHeight: variables.lineHeightPlusAdText,
    },

    plusPageButtons: {
      paddingHorizontal: 24,
      gap: 4,
    },

    plusPageButton: {
      backgroundColor: theme.textOnBrand,
    },

    plusPageButtonText: {
      color: theme.white,
    },

    plusPageQuietButtonText: {
      color: theme.textOnBrand,
    },

    // The sheet that says a limit of the free plan was reached.
    plusLimitSheet: {
      paddingTop: 8,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      backgroundColor: theme.cardBG,
    },

    plusLimitSheetContent: {
      paddingHorizontal: 20,
      paddingBottom: 26,
    },

    plusLimitSheetHandle: {
      alignSelf: 'center',
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: theme.icon,
    },

    plusLimitSheetPicture: {
      flexDirection: 'row',
      justifyContent: 'center',
      marginTop: 20,
      marginBottom: 14,
    },

    plusLimitSheetText: {
      marginTop: 6,
      marginHorizontal: 8,
      marginBottom: 20,
      color: theme.textSupporting,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightXLarge,
      textAlign: 'center',
    },

    // What there is, side by side with a gap cut into the one before, and in
    // dashes what would be one more.
    plusLimitSheetTile: {
      borderWidth: 3,
      borderColor: theme.cardBG,
      backgroundColor: theme.cardBG,
    },

    plusLimitSheetTileNext: {
      marginLeft: -14,
    },

    plusLimitSheetTileExtra: {
      borderColor: theme.icon,
      borderStyle: 'dashed',
    },

    // Only what's in it, or the tile under it would shine through.
    plusLimitSheetTileExtraContent: {
      opacity: 0.85,
    },

    plusLimitSheetFace: {
      width: 60,
      height: 60,
      borderRadius: 30,
    },

    notificationBell: {
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // The ring around the number, 2 wide. It's a disc behind the badge, not a
    // border on it: a border would take its width from the badge. The badge
    // itself sits 6 from the top of the target and ends at its right edge, so a
    // wider number grows to the left.
    notificationBellCount: {
      position: 'absolute',
      top: 4,
      right: -2,
      padding: 2,
      borderRadius: 11,
      backgroundColor: theme.appBG,
    },

    // The Friends tab's row (`UserOverview`): a 52 pt photo in a 72 pt row, the
    // same name and second line. `minHeight`, because the second line may take
    // two.
    notificationRowContent: {
      flex: 1,
      minHeight: 72,
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 16,
      paddingVertical: 8,
      gap: 14,
    },

    // The bottom padding lifts it above the middle of the screen.
    notificationsEmpty: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 44,
      paddingBottom: 132,
    },

    notificationsEmptyTitle: {
      lineHeight: variables.notificationsEmptyTitleLineHeight,
    },

    kirokuPhoto: {
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      backgroundColor: theme.white,
    },

    // White on white needs an edge.
    kirokuPhotoEdge: {
      borderWidth: 1,
      borderColor: theme.border,
    },

    // The header pads its right-hand group for buttons narrower than these.
    sessionSummaryActions: {
      flexDirection: 'row',
      marginRight: -12,
    },

    // A full touch target that takes only the room of its dots, so that they
    // end where the row does and a name keeps what it can on a small phone.
    sessionMemberMenuButton: {
      marginHorizontal: -12,
    },

    // Who can take over when the host leaves. Three people and a half, so that
    // a longer list is seen to go on, and the buttons under it stay in sight.
    newHostList: {
      maxHeight: (variables.avatarSizeSmall + 16) * 3.5,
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

    sessionPeopleAvatar: {
      height: variables.avatarSizeSmaller,
      width: variables.avatarSizeSmaller,
      borderRadius: variables.avatarSizeSmaller / 2,
      borderWidth: 2,
      borderColor: theme.cardBG,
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
      lineHeight: variables.sessionJoinCodeLineHeight,
      letterSpacing: 6,
      textAlign: 'center',
    },

    // Statistics (docs/statistics.md). One card for everything below the time
    // control: the feed card's surface and corners, with a tighter inset.
    statsCard: {
      backgroundColor: theme.cardBG,
      borderRadius: 12,
      marginHorizontal: 12,
      marginBottom: 10,
      padding: 14,
    },

    statsCardTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.fontSizeNormalHeight,
    },

    // The period's units, the one large figure on the screen.
    statsHeroNumber: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
      fontSize: variables.sessionSummaryUnitsFontSize,
      lineHeight: variables.sessionSummaryUnitsLineHeight,
    },

    statsHeroUnit: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeLarge,
      lineHeight: variables.fontSizeNormalHeight,
    },

    // A figure inside a card, as in the monthly card on Home.
    statsFigure: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
      fontSize: variables.statsFigureFontSize,
      lineHeight: variables.statsFigureLineHeight,
    },

    // The sign between two of them.
    statsTimes: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeLarge,
      lineHeight: variables.statsFigureLineHeight,
    },

    statsText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.text,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.fontSizeNormalHeight,
    },

    statsNote: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    statsAxisText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeSmall,
      lineHeight: variables.statsAxisLineHeight,
    },

    statsAxisTextStrong: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
    },

    // What a selected bar says, in the place of the card's headline.
    statsReading: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
    },

    // Room for two lines however many there are, so what's below never moves.
    statsTwoLines: {
      minHeight: 2 * variables.fontSizeNormalHeight,
    },

    // As high as what a selected bar brings: a link and, beside it, two lines.
    statsPatternHeadline: {
      minHeight: Math.max(
        variables.touchTargetSize,
        variables.fontSizeNormalHeight + variables.lineHeightLarge,
      ),
    },

    statsLegend: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: 16,
    },

    // The days of a period in one bar, a part for each colour.
    statsDaysBar: {
      flexDirection: 'row',
      gap: 2,
      height: 10,
      marginVertical: 8,
    },

    statsDaysBarStart: {
      borderTopLeftRadius: 4,
      borderBottomLeftRadius: 4,
    },

    statsDaysBarEnd: {
      borderTopRightRadius: 4,
      borderBottomRightRadius: 4,
    },

    statsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: variables.touchTargetSize,
      gap: 10,
    },

    // As wide as the largest icon, so the names line up.
    statsDrinkIcon: {
      width: 24,
      alignItems: 'center',
    },

    // A drink's name and figures. With large text the figures go under the
    // name, whole.
    statsDrinkFigures: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      justifyContent: 'space-between',
      columnGap: 8,
    },

    statsSheet: {
      minHeight: 240,
      maxHeight: 560,
    },

    // Its cross stands as far from the edge as the sheet's text.
    statsSheetClose: {
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
      marginRight: -4,
      alignItems: 'center',
      justifyContent: 'center',
    },

    // A line under the last card, in line with the text inside them.
    statsAfterword: {
      marginHorizontal: 26,
      paddingVertical: 4,
    },

    // The time control. Its rows run edge to edge and scroll under nothing.
    statsPeriodTabs: {
      flexDirection: 'row',
      marginHorizontal: 12,
      paddingHorizontal: 3,
      borderRadius: 12,
      backgroundColor: theme.cardBG,
    },

    // As high as the control, so the whole of it can be pressed.
    statsPeriodTab: {
      minHeight: variables.touchTargetSize,
      paddingVertical: 3,
    },

    statsPeriodTabPill: {
      flexGrow: 1,
      paddingHorizontal: 4,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 9,
    },

    // The period on screen, among the tabs and in the list of all of them.
    statsPeriodSelected: {
      backgroundColor: theme.buttonDefaultBG,
    },

    statsPeriodTabText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.textSupporting,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    statsPeriodBar: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 58,
      paddingHorizontal: 16,
    },

    // What covers the cards that scroll under the bar.
    statsPeriodBarFill: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: theme.appBG,
    },

    // The period's name, over the comparison when that is only a text.
    // The padding only shows around a name that takes two lines.
    statsPeriodName: {
      justifyContent: 'center',
      minHeight: variables.touchTargetSize,
      paddingVertical: 5,
    },

    // A comparison to switch is a target of its own. The two texts keep to each
    // other, and the lower target reaches over the empty top of the first card.
    // The bar is that much higher than it looks, because on Android a touch
    // outside its parent isn't felt.
    statsPeriodNameAboveSwitch: {
      justifyContent: 'flex-end',
      paddingTop: 10,
      paddingBottom: 0,
    },
    // Room below the text and not a height, as the text can take two lines.
    statsPeriodSwitch: {
      paddingBottom: STATS_SWITCH_ROOM,
    },
    statsPeriodBarFillWithSwitch: {
      bottom: STATS_SWITCH_REACH,
    },
    statsCardsUnderSwitch: {
      marginTop: -STATS_SWITCH_REACH,
    },

    // The place of the two, as high as they look, with blocks for the texts.
    statsPeriodBarHeldWithSwitch: {
      alignItems: 'flex-end',
      minHeight:
        variables.touchTargetSize +
        variables.lineHeightLarge +
        STATS_SWITCH_GAP,
      paddingBottom: STATS_SWITCH_GAP + 3,
    },

    // The two arrows, whose circles stand in line with the cards' edge.
    statsPeriodArrows: {
      flexDirection: 'row',
      marginRight: -6,
    },

    // A period in the list of all of them. Its height is known before it's
    // drawn, so the list can open in the middle.
    statsPeriodRow: {
      flexDirection: 'row',
      alignItems: 'center',
      height: variables.statsPeriodRowHeight,
      gap: 8,
      marginHorizontal: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: 10,
    },

    // Around the pill below, which is drawn smaller than a finger needs.
    statsLinkTarget: {
      justifyContent: 'center',
      minWidth: variables.touchTargetSize,
      minHeight: variables.touchTargetSize,
    },

    // A small pill that opens the sessions behind a figure.
    statsLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      minHeight: 32,
      paddingLeft: 12,
      paddingRight: 8,
      borderRadius: 16,
      backgroundColor: theme.buttonDefaultBG,
    },

    statsLinkText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    // The tabs under the header, drawn as one segmented control.
    sessionTabs: {
      flexShrink: 0,
      marginHorizontal: 12,
      marginBottom: 8,
      padding: variables.sessionTabsPadding,
      borderRadius: 14,
      backgroundColor: theme.cardBG,
    },

    // Without a padding of its own: a share of the width that something in it is
    // from an edge is of the inside on iOS and Android, and of all of it on web.
    sessionTabsRow: {
      flexDirection: 'row',
      gap: variables.sessionTabsGap,
    },

    sessionTab: {
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
    },

    sessionTabText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeNormal,
      color: theme.textSupporting,
    },

    // A tab's content. They lie on top of each other, and `SessionTabPager`
    // moves them side by side.
    sessionTabPanel: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },

    // Where drinks are logged on the session screen: a wheel that picks the
    // drink, a stepper each for its size and strength, and one button.
    addDrinkPanel: {
      flex: 1,
      minHeight: 0,
      justifyContent: 'flex-end',
      gap: variables.addDrinkPanelGap,
      paddingTop: 4,
      paddingBottom: variables.addDrinkPanelBottomPadding,
      paddingHorizontal: 14,
    },

    // One-tap logging (docs/one-tap-logging.md): a line over the drink buttons,
    // and the buttons as rows or as tiles. They share the height there is, so
    // each says how it grows and shrinks in full: on phones `flex: 1` with one
    // part of it changed doesn't mean what it does on the web.
    drinkButtonsPanel: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minHeight: 0,
      justifyContent: 'flex-end',
      gap: 8,
      paddingTop: 10,
      paddingHorizontal: 12,
      paddingBottom: 14,
    },

    drinkButtonsPanelTiny: {
      gap: 6,
      paddingTop: 8,
      paddingBottom: 10,
    },

    drinkButtonsHeader: {
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingLeft: 6,
    },

    drinkButtonsHeaderTiny: {
      minHeight: 36,
    },

    drinkButtonsHint: {
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.drinkButtonsHintLineHeight,
      color: theme.textSupporting,
    },

    drinkButtonsPill: {
      height: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 14,
      borderRadius: 20,
      borderWidth: 1.5,
      borderColor: theme.border,
    },

    drinkButtonsPillTiny: {
      height: 36,
    },

    drinkButtonsPillOn: {
      backgroundColor: theme.appColor,
      borderColor: theme.appColor,
    },

    drinkButtonsPillText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLabel,
      color: theme.text,
      fontVariant: ['tabular-nums'],
    },

    drinkButtonsPillTextOn: {
      color: theme.textOnBrand,
    },

    drinkButtonRows: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minHeight: 0,
      maxHeight: variables.drinkButtonRowsMaxHeight,
      gap: 6,
    },

    drinkButtonRowsTiny: {
      gap: 4,
    },

    drinkButtonTiles: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minHeight: 0,
      maxHeight: variables.drinkButtonTilesMaxHeight,
      gap: 8,
    },

    drinkButtonTilesTiny: {
      gap: 6,
    },

    drinkButtonTilesLine: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minHeight: 0,
      flexDirection: 'row',
      gap: 8,
    },

    drinkButtonTilesLineTiny: {
      gap: 6,
    },

    // An equal part of the height (a row) or of the width (a tile).
    drinkButtonShare: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minHeight: 0,
      minWidth: 0,
    },

    drinkButtonRow: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minHeight: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingLeft: 10,
      paddingRight: 6,
      borderRadius: 14,
      backgroundColor: theme.cardBG,
      ...userSelect.userSelectNone,
    },

    drinkButtonRowIcon: {
      width: 36,
      alignItems: 'center',
    },

    drinkButtonTile: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minHeight: 0,
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      paddingTop: 12,
      paddingRight: 10,
      paddingBottom: 10,
      paddingLeft: 14,
      borderRadius: 16,
      backgroundColor: theme.buttonDefaultBG,
      ...userSelect.userSelectNone,
    },

    drinkButtonTileTiny: {
      paddingTop: 7,
      paddingRight: 8,
      paddingBottom: 6,
      paddingLeft: 10,
      borderRadius: 14,
    },

    // "Something else", under the tiles and across both columns.
    drinkButtonWide: {
      height: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingLeft: 14,
      paddingRight: 8,
      borderRadius: 16,
      backgroundColor: theme.buttonDefaultBG,
      ...userSelect.userSelectNone,
    },

    drinkButtonWideTiny: {
      height: 44,
      borderRadius: 14,
    },

    // While drinks are taken back, a type there is none of.
    drinkButtonEmpty: {
      opacity: 0.32,
    },

    drinkButtonTexts: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minWidth: 0,
    },

    drinkButtonTileTexts: {
      maxWidth: '100%',
    },

    drinkButtonName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.drinkButtonNameFontSize,
      lineHeight: variables.drinkButtonNameLineHeight,
      color: theme.text,
    },

    drinkButtonRowNameTiny: {
      fontSize: variables.drinkButtonRowNameFontSizeTiny,
      lineHeight: variables.drinkButtonRowNameLineHeightTiny,
    },

    drinkButtonTileNameShort: {
      fontSize: variables.drinkButtonNameFontSizeShort,
      lineHeight: variables.drinkButtonNameLineHeightShort,
    },

    drinkButtonTileNameTiny: {
      fontSize: variables.drinkButtonTileNameFontSizeTiny,
      lineHeight: variables.drinkButtonTileNameLineHeightTiny,
    },

    drinkButtonWideName: {
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.lineHeightNormal,
    },

    drinkButtonServing: {
      fontSize: variables.drinkButtonServingFontSize,
      lineHeight: variables.drinkButtonServingLineHeight,
      color: theme.textSupporting,
      fontVariant: ['tabular-nums'],
    },

    drinkButtonServingTiny: {
      fontSize: variables.drinkButtonServingFontSizeTiny,
      lineHeight: variables.drinkButtonServingLineHeightTiny,
    },

    // The count and the plus beside it, in the corner of a tile.
    drinkButtonTileCorner: {
      position: 'absolute',
      top: 8,
      right: 8,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },

    drinkButtonTileCornerTiny: {
      top: 5,
      right: 5,
      gap: 4,
    },

    drinkButtonCount: {
      height: 26,
      minWidth: 26,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 8,
      borderRadius: 13,
      backgroundColor: theme.appColor,
    },

    drinkButtonCountLarge: {
      height: 32,
      minWidth: 32,
      paddingHorizontal: 10,
      borderRadius: 16,
    },

    drinkButtonCountText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.drinkButtonCountFontSize,
      color: theme.textOnBrand,
      fontVariant: ['tabular-nums'],
    },

    drinkButtonCountTextLarge: {
      fontSize: variables.drinkButtonCountFontSizeLarge,
    },

    // The plus of a row follows the row's height, 6 from its top and bottom.
    drinkButtonRowSignSpace: {
      alignSelf: 'stretch',
      justifyContent: 'center',
      paddingVertical: 6,
    },

    drinkButtonRowSign: {
      width: 60,
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 0,
      minHeight: 32,
      maxHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: theme.buttonDefaultBG,
    },

    drinkButtonRoundSign: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 16,
      backgroundColor: theme.hoverComponentBG,
    },

    drinkButtonRoundSignTiny: {
      width: 26,
      height: 26,
      borderRadius: 13,
    },

    // A minus in the plus's place.
    drinkButtonSignMinus: {
      borderWidth: 1.5,
      borderColor: theme.danger,
      backgroundColor: 'transparent',
    },

    // The choice between the two layouts, in Settings > Preferences.
    drinkButtonsLayoutPill: {
      minHeight: 40,
      paddingHorizontal: 16,
      borderRadius: 20,
    },

    // The wheel takes all the room the rest of the screen leaves, and is never
    // lower than its middle row: that is what a 320 by 568 screen has left
    // with the steppers open.
    drinkWheel: {
      flex: 1,
      minHeight: variables.drinkWheelRowHeight * 1.2,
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

    // One width for every drink type's icon, so names beside them line up.
    drinkTypeIcon: {
      width: 40,
      alignItems: 'center',
    },

    drinkWheelRowName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flexShrink: 1,
      fontSize: variables.drinkWheelRowNameFontSize,
      lineHeight: variables.drinkWheelRowNameLineHeight,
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

    // The bar above the add button, and the card it grows into.
    servingDetails: {
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: theme.cardBG,
    },

    servingDetailsBar: {
      height: variables.touchTargetSize,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingHorizontal: 16,
      ...userSelect.userSelectNone,
    },

    // In front of the steppers, which start under its lower edge.
    servingDetailsBarWrapper: {
      zIndex: 1,
    },

    // The arrow moves up a little, to stand over and between the labels.
    servingDetailsBarOpen: {
      paddingBottom: variables.servingDetailsBarOverlap / 2,
    },

    servingDetailsBarText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flexShrink: 1,
      fontSize: variables.fontSizeNormal,
      color: theme.text,
      fontVariant: ['tabular-nums'],
    },

    servingSteppers: {
      flexDirection: 'row',
      gap: 10,
    },

    servingStepper: {
      flex: 1,
      minWidth: 0,
      height: variables.servingStepperHeight,
      alignItems: 'center',
      gap: 2,
      paddingTop: 8,
      paddingBottom: 6,
      paddingHorizontal: 6,
      borderRadius: 16,
      backgroundColor: theme.cardBG,
      // A finger held on a button must not select the text beside it.
      ...userSelect.userSelectNone,
    },

    microCapsLabel: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeSmall,
      lineHeight: variables.microCapsLabelLineHeight,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      color: theme.textSupporting,
    },

    servingStepperRow: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },

    servingStepperButton: {
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: theme.buttonDefaultBG,
    },

    servingStepperRowNarrow: {
      gap: 2,
    },

    servingStepperButtonNarrow: {
      width: variables.servingStepperButtonNarrowWidth,
    },

    // The end of the steps: the button stays where it is and goes quiet.
    servingStepperButtonDisabled: {
      opacity: 0.35,
    },

    // A stepper's value, which opens the number pad.
    servingField: {
      height: variables.touchTargetSize,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: theme.border,
    },

    servingFieldOpen: {
      borderWidth: 2,
      borderColor: theme.success,
    },

    servingFieldUnfinished: {
      borderColor: theme.danger,
    },

    servingFieldText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
      fontVariant: ['tabular-nums'],
    },

    servingFieldTextUnfinished: {
      color: theme.danger,
    },

    // Behind a value nothing has been typed over yet: the next key replaces it.
    // It reaches past the number without moving the unit.
    servingFieldSelection: {
      paddingHorizontal: 2,
      marginHorizontal: -2,
      borderRadius: 4,
    },

    servingFieldCaret: {
      width: 2,
      height: 20,
      marginHorizontal: 1,
      borderRadius: 1,
      backgroundColor: theme.success,
    },

    // The number pad, as a card.
    servingPad: {
      gap: variables.servingPadGap,
      padding: variables.servingPadPadding,
      borderRadius: 20,
      borderWidth: variables.servingPadBorder,
      borderColor: theme.border,
      backgroundColor: theme.cardSoftBG,
      ...userSelect.userSelectNone,
    },

    // On the session screen it covers the wheel and stands on the steppers,
    // which stay in use with it. Its parent is the whole tab and not the add
    // panel: Android gives no touches to what is drawn outside of its parent,
    // and the pad is taller than the wheel on most phones.
    servingPadFloating: {
      position: 'absolute',
      left: 8,
      right: 8,
      bottom: variables.servingPadBottom,
      boxShadow: shadows.servingPad,
    },

    // In a drink's sheet it has a place of its own under the steppers. Its
    // shadow falls upward and would lie on them.
    servingPadInFlow: {
      marginTop: variables.servingPadInFlowGap,
    },

    servingPadHeader: {
      height: variables.servingPadHeaderHeight,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingLeft: 6,
    },

    servingPadDrinkName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flexShrink: 1,
      fontSize: variables.fontSizeNormal,
      color: theme.text,
    },

    // "Size" or "Strength", and the range once a value is outside of it. The
    // drink's name gives way before this does.
    servingPadDimension: {
      flexGrow: 1,
      flexShrink: 0,
      fontSize: variables.fontSizeNormal,
      color: theme.textSupporting,
    },

    servingPadRange: {
      color: theme.danger,
    },

    servingPadDone: {
      height: 36,
      justifyContent: 'center',
      paddingHorizontal: 16,
      borderRadius: 18,
      backgroundColor: theme.buttonDefaultBG,
    },

    servingPadDoneText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLabel,
      color: theme.text,
    },

    servingPadTypedBefore: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingLeft: 6,
    },

    servingPadChip: {
      height: variables.servingPadChipHeight,
      justifyContent: 'center',
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: theme.searchBarBG,
    },

    servingPadChipText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeNormal,
      color: theme.text,
      fontVariant: ['tabular-nums'],
    },

    servingPadKeys: {
      gap: variables.servingPadKeyGap,
    },

    servingPadKeyRow: {
      flexDirection: 'row',
      gap: variables.servingPadKeyGap,
    },

    // Its height is set where it is used: a small screen has less for it.
    servingPadKey: {
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: theme.searchBarBG,
    },

    servingPadPressed: {
      backgroundColor: theme.buttonDefaultBG,
    },

    servingPadKeyDisabled: {
      opacity: 0.3,
    },

    servingPadKeyText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.servingPadKeyFontSize,
      lineHeight: variables.servingPadKeyLineHeight,
      color: theme.text,
    },

    addDrinkButton: {
      height: variables.addDrinkButtonHeight,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingHorizontal: 20,
      borderRadius: 18,
      backgroundColor: theme.success,
    },

    // Beside Round the button is narrower, and its padding gives way so the
    // longest drink names still fit on a small phone.
    addDrinkButtonBesideRound: {
      gap: 8,
      paddingHorizontal: 10,
    },

    // Add and Round while the value on the number pad isn't finished.
    addDrinkButtonDisabled: {
      opacity: 0.4,
    },

    // The add button, and while others are out with the user Round before it.
    // The gap is wide enough that a thumb on one doesn't reach the other.
    addDrinkRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: 12,
    },

    // On the quiet fill, so Add stays the panel's one bright button.
    roundButton: {
      height: variables.addDrinkButtonHeight,
      minWidth: 78,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
      paddingHorizontal: 12,
      borderRadius: 18,
      backgroundColor: theme.buttonDefaultBG,
    },

    roundButtonText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeNormal,
      color: theme.text,
    },

    roundButtonPeople: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },

    roundButtonCount: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeNormal,
      color: theme.text,
      fontVariant: ['tabular-nums'],
    },

    addDrinkButtonText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flexShrink: 1,
      fontSize: variables.fontSizeLarge,
      color: theme.textDark,
    },

    // Drink types as a list of cards: the picker of usual drinks, and Home
    // before the first session. On a wide screen the list stops growing.
    drinkCardColumn: {
      width: '100%',
      maxWidth: 520,
      alignSelf: 'center',
    },

    drinkCard: {
      borderRadius: 12,
      backgroundColor: theme.cardSoftBG,
      overflow: 'hidden',
      ...userSelect.userSelectNone,
    },

    drinkCardHovered: {
      backgroundColor: theme.cardBG,
    },

    // The name and a serving under it fit in the row's height, so a row is as
    // tall with a serving as without one.
    drinkCardRow: {
      minHeight: variables.drinkCardRowHeight,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingLeft: 10,
      paddingRight: 16,
    },

    drinkCardLabel: {
      flex: 1,
      minWidth: 0,
      alignItems: 'flex-start',
      paddingTop: 8,
      paddingBottom: 8,
    },

    drinkCardName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLarge,
      lineHeight: variables.lineHeightSizeh2,
      color: theme.text,
    },

    drinkCardServing: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      flexShrink: 1,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
      color: theme.textSupporting,
      fontVariant: ['tabular-nums'],
    },

    drinkCardServingText: {
      marginTop: 2,
    },

    // The space under the text belongs to the button (its label has `pb0`), so
    // there is more to tap than the text.
    drinkCardServingButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingTop: 2,
      paddingBottom: 8,
      paddingRight: 16,
    },

    // Picked or not, as a disc with a check in it or an empty ring.
    drinkCardCheck: {
      width: 26,
      height: 26,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      borderWidth: 2,
      borderColor: theme.borderLighter,
    },

    drinkCardCheckPicked: {
      borderColor: theme.success,
      backgroundColor: theme.success,
    },

    drinkCardPlus: {
      width: 36,
      height: 36,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 18,
      backgroundColor: theme.success,
    },

    // On a screen 360 wide the gap leaves each stepper just its smallest width.
    drinkCardSteppers: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 4,
      paddingTop: 2,
      paddingBottom: 6,
      paddingHorizontal: 6,
    },

    // When the value of either wouldn't fit, the steppers go one under the other.
    drinkCardStepper: {
      minWidth: variables.drinkCardStepperMinWidth,
    },

    // One of the two other ways to begin, under the first drinks on Home. In a
    // row that wraps: equally wide side by side, or one under the other where
    // the texts don't fit.
    firstDrinkOtherStart: {
      flexGrow: 1,
      flexBasis: 0,
      minWidth: variables.firstDrinkOtherStartMinWidth,
    },

    firstDrinkOtherStartButton: {
      minHeight: variables.componentSizeMedium,
    },

    // The sheet a logged drink opens: section labels and rows of choices
    // that share the sheet's width.
    captureSheetLabel: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeSmall,
      lineHeight: variables.microCapsLabelLineHeight,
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

    // "Custom" and "2000 ml" need nearly the whole width of a chip on the
    // narrowest phones.
    captureServingChip: {
      paddingHorizontal: 1,
    },

    captureChipSelected: {
      backgroundColor: theme.success,
    },

    captureChipText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.captureChipTextLineHeight,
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
      lineHeight: variables.captureChipDetailLineHeight,
      textAlign: 'center',
      color: theme.textSupporting,
      fontVariant: ['tabular-nums'],
    },

    // The last drink on the session screen: a card under the totals with a
    // label, a way into the whole session, and the drink's row.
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
    },

    // The room of one drink, whether there is one yet or not.
    sessionDrinkStripRow: {
      height: variables.sessionDrinkRowHeight,
      justifyContent: 'center',
    },

    // One drink in the session screen's list: when, what, and a way in.
    // Whose drink a row of a shared session is, after the drink's name.
    sessionDrinkRowAvatar: {
      height: variables.avatarSizeSubscript,
      width: variables.avatarSizeSubscript,
      borderRadius: variables.avatarSizeSubscript / 2,
    },

    // Who a round was for, in the drink's sheet: a small pill per person.
    roundPeople: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },

    roundPerson: {
      maxWidth: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 5,
      paddingLeft: 6,
      paddingRight: 10,
      borderRadius: 16,
      backgroundColor: theme.hoverComponentBG,
    },

    // A drink nobody has claimed: the pill's outline, waiting for a face.
    roundPersonUnclaimed: {
      paddingLeft: 10,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: theme.textSupporting,
      backgroundColor: theme.transparent,
    },

    // The one whose drink the sheet is about, as the chips below mark theirs.
    roundPersonSelected: {
      backgroundColor: theme.success,
    },

    roundPersonName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flexShrink: 1,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.fontSizeNormalHeight,
      color: theme.text,
    },

    roundSectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },

    roundSectionAction: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 10,
    },

    // A line under a control of a shared session's drink, saying what it does.
    sharedDrinkNote: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      marginTop: 8,
      marginHorizontal: 2,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.sharedDrinkNoteLineHeight,
      color: theme.textSupporting,
    },

    sessionDrinkRow: {
      // The strip is this high whatever it shows, so a row must not come out
      // taller, also with the largest text size: hence the little padding.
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
      lineHeight: variables.sessionDrinkRowDetailLineHeight,
      color: theme.textSupporting,
      fontVariant: ['tabular-nums'],
    },

    // A row that is removed by swiping it left: the strip it uncovers, the
    // part that slides, and the wash that marks a row as just added.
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
      width: variables.touchTargetSize,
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
      boxShadow: shadows.toast,
    },

    // At the right edge, with the action on the left (`SessionUndoToast`).
    sessionToastActionFirst: {
      alignSelf: 'flex-end',
      right: 10,
      flexDirection: 'row-reverse',
      paddingLeft: 6,
      paddingRight: 16,
    },

    // A line that only says something, with no action to give it its height.
    sessionToastWithoutAction: {
      paddingRight: 16,
      paddingVertical: 12,
    },

    sessionToastText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      flexShrink: 1,
      fontSize: variables.fontSizeLabel,
      color: theme.appBG,
    },

    sessionToastAction: {
      minHeight: variables.touchTargetSize,
      // "Edit" is a little narrower than that.
      minWidth: variables.touchTargetSize,
      alignItems: 'center',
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
      minHeight: variables.touchTargetSize,
      paddingLeft: 16,
      paddingRight: 6,
      borderRadius: 14,
      backgroundColor: theme.text,
      boxShadow: shadows.toast,
    },

    numericSlider: {
      height: variables.numericSliderHeight,
      width: variables.numericSliderWidth,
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

    opacity0: {
      opacity: 0,
    },

    opacitySemiTransparent: {
      opacity: 0.5,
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

    pageWrapper: {
      width: '100%',
      alignItems: 'center',
      padding: 20,
    },

    pointerEventsNone,

    pointerEventsAuto,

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

    profileFriendsInfoContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyItems: 'between',
      ...spacing.pv1,
      ...spacing.mh4, // Horizontal margin to align the border
    },

    // The button's centre lies on the photo's edge, at the lower right.
    profilePhotoChange: {
      position: 'absolute',
      right: -4,
      bottom: -4,
    },

    // The ring in the page's colour sets the button apart from the photo.
    profilePhotoChangeButton: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 3,
      borderColor: theme.appBG,
      backgroundColor: theme.buttonDefaultBG,
      alignItems: 'center',
      justifyContent: 'center',
    },

    rightLabelMenuItem: {
      fontSize: variables.fontSizeLabel,
      color: theme.textSupporting,
    },

    onboardingNavigatorOuterView: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },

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
      fontSize: variables.sectionTitleFontSize,
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      lineHeight: variables.sectionTitleLineHeight,
      color: theme.textSupporting,
    },

    sectionTitleSimple: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.sectionTitleFontSize,
      lineHeight: variables.sectionTitleLineHeight,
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

    sessionsCalendarCompactSkeleton: {
      backgroundColor: theme.componentBG,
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

    // Fixed-size slot for the revert / jump control or a spinner, so the nav
    // buttons after it never shift when either toggles in or out.
    periodHeaderSideSlot: {
      flexDirection: 'row',
      gap: 8,
      minWidth: 24,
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

    // The place around one that a finger can press, where there is room for it.
    periodHeaderNavTarget: {
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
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

    sessionsCalendarDayNamesRow: {
      flexDirection: 'row',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.appBG,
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

    signUpScreen: {
      backgroundColor: theme.appBG,
      minHeight: '100%',
      flex: 1,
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

    signInProviderButtonLabel: {
      fontSize: variables.signInProviderButtonFontSize,
      fontWeight: '600',
    },

    appleSignInButton: {
      backgroundColor: theme.black,
    },

    appleSignInButtonLabel: {
      color: theme.white,
    },

    appleSignInNativeButton: {
      height: 48,
      width: '100%',
    },

    googleSignInButton: {
      backgroundColor: theme.white,
      borderWidth: 1,
      borderColor: theme.googleButtonBorder,
    },

    googleSignInButtonLabel: {
      color: theme.googleButtonText,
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

    optionRow: {
      minHeight: variables.optionRowHeight,
      paddingTop: 12,
      paddingBottom: 12,
    },

    optionDisplayName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      minHeight: variables.alternateTextHeight,
      lineHeight: variables.lineHeightXLarge,
      ...whiteSpace.noWrap,
    },

    sidebarLinkInner: {
      alignItems: 'center',
      flexDirection: 'row',
      paddingLeft: 20,
      paddingRight: 20,
    },

    sidebarLinkText: {
      color: theme.textSupporting,
      fontSize: variables.fontSizeNormal,
      textDecorationLine: 'none',
      overflow: 'hidden',
    },

    sidebarLinkActive: {
      backgroundColor: theme.buttonHoveredBG,
      textDecorationLine: 'none',
    },

    sidebarLinkTextBold: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.heading,
    },

    splashScreenHider: {
      backgroundColor: theme.splashBG,
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 20,
    },

    splashScreenBG: {
      backgroundColor: theme.splashBG,
    },

    // iOS only: the storyboard asset is 108pt (108/216/324 at 1x/2x/3x). The logo
    // of the JS overlay is as large, so the native to JS handoff doesn't show.
    // Android's native module says how large its own is.
    splashScreenLogo: {
      width: 108,
      height: 108,
    },

    settingValueButton: {
      backgroundColor: theme.buttonDefaultBG,
      borderRadius: variables.componentBorderRadiusNormal,
      minWidth: variables.componentSizeNormal,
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

    furtherDetailsText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeSmall,
      color: theme.textSupporting,
    },

    toggleSwitchLockIcon: {
      width: variables.iconSizeExtraSmall,
      height: variables.iconSizeExtraSmall,
    },

    mutedTextLabel: {
      color: theme.textSupporting,
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
    },

    textMicro: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeSmall,
      lineHeight: variables.lineHeightSmall,
    },

    textMicroSupporting: {
      color: theme.textSupporting,
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeSmall,
      lineHeight: variables.lineHeightSmall,
    },

    textPlainColor: {
      color: theme.text,
    },

    textIconColor: {
      color: theme.icon,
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

    textSuccess: {
      color: theme.success,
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

    textInputContainer: {
      flex: 1,
      justifyContent: 'center',
      height: '100%',
      backgroundColor: 'transparent',
      borderBottomWidth: 2,
      borderColor: theme.border,
      overflow: 'hidden',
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

    textAlignCenter: {
      textAlign: 'center',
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

    touchableButtonImage: {
      alignItems: 'center',
      height: variables.componentSizeNormal,
      justifyContent: 'center',
      width: variables.componentSizeNormal,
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

    visibilityHidden: {
      ...visibility.hidden,
    },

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

    radioButton: {
      width: variables.iconSizeNormal,
      height: variables.iconSizeNormal,
      borderRadius: variables.iconSizeNormal / 2,
      borderWidth: 2,
      borderColor: theme.border,
      alignItems: 'center',
      justifyContent: 'center',
    },

    radioButtonSelected: {
      borderColor: theme.success,
    },

    radioButtonDot: {
      width: variables.iconSizeNormal / 2,
      height: variables.iconSizeNormal / 2,
      borderRadius: variables.iconSizeNormal / 4,
      backgroundColor: theme.success,
    },

    // "Best value" and hero tags reuse the shared <Badge> component; these only
    // adjust its defaults: fix on-brand text contrast, and anchor the floating
    // best-value tag to the plan card.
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

    textOnBrand: {
      color: theme.textOnBrand,
    },

    // Kiroku Plus (docs/premium.md, 9.4)
    plusHeroRows: {
      position: 'absolute',
      left: 0,
      right: 0,
      gap: PLUS_HERO_GAP,
    },

    // An animated text doesn't get the app's font by itself.
    plusHeroLabel: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
    },

    plusHeroRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: PLUS_HERO_GAP,
    },

    plusHeroCoin: {
      position: 'absolute',
      left: 0,
      right: 0,
      alignItems: 'center',
    },

    // The coin's own shape, a little smaller than its picture. A shadow isn't
    // drawn under the view that casts it, so this lies behind the coin.
    plusHeroCoinShadow: {
      position: 'absolute',
      top: 4,
      width: 76,
      height: 76,
      borderRadius: 38,
      boxShadow: shadows.plusCoin,
    },

    plusTitle: {
      ...headlineFont,
      color: theme.heading,
      fontSize: variables.fontSizeXXLarge,
      lineHeight: variables.lineHeightXXXLarge,
      textAlign: 'center',
      marginTop: 14,
      marginBottom: 6,
    },

    plusSubtitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      color: theme.textSupporting,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.fontSizeNormalHeight,
      textAlign: 'center',
      marginHorizontal: 24,
      marginBottom: 20,
    },

    plusCard: {
      backgroundColor: theme.cardBG,
      borderRadius: variables.componentBorderRadiusLarge,
      paddingHorizontal: 16,
      paddingVertical: 4,
    },

    plusFreeCard: {
      backgroundColor: theme.cardSoftBG,
      borderRadius: variables.componentBorderRadiusLarge,
      marginTop: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },

    plusPerk: {
      flexDirection: 'row',
      gap: 14,
      paddingVertical: 12,
    },

    plusLinkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      minHeight: variables.touchTargetSize,
      paddingVertical: 12,
    },

    plusHairline: {
      borderTopWidth: 1,
      borderTopColor: theme.separator,
    },

    // Four of a palette's colors where another perk has an icon.
    plusPerkSwatches: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 1,
      width: variables.iconSizeNormal,
      height: variables.iconSizeNormal,
    },

    plusPerkSwatch: {
      width: 9.5,
      height: 9.5,
      borderRadius: 2.5,
    },

    plusLinks: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      columnGap: 20,
      marginTop: 12,
    },

    plusLink: {
      minHeight: variables.touchTargetSize,
      justifyContent: 'center',
    },

    plusFooter: {
      backgroundColor: theme.appBG,
      paddingTop: 12,
      paddingHorizontal: 20,
    },

    // As high as the price that comes in its place.
    plusFooterWait: {
      paddingVertical: 6,
    },

    plusFooterText: {
      marginBottom: 10,
      textAlign: 'center',
    },

    plusFooterTerms: {
      textAlign: 'center',
      marginTop: 8,
    },

    plusNotice: {
      ...FontUtils.fontFamily.platform.EXP_NEUE,
      fontSize: variables.fontSizeNormal,
      lineHeight: variables.fontSizeNormalHeight,
      textAlign: 'center',
      marginBottom: 10,
    },

    // Between the line under the title and the list, as far from both.
    plusNoticeInPage: {
      marginBottom: 20,
    },

    // The payment that failed, over the rest of a member's page.
    plusWarning: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      marginTop: 10,
      marginBottom: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderRadius: variables.componentBorderRadiusLarge,
      backgroundColor: theme.cardBG,
    },

    // Under the button of a member, as high as a finger needs.
    plusSecondaryButton: {
      minHeight: variables.touchTargetSize,
    },

    plusPriceRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'baseline',
      justifyContent: 'center',
      columnGap: 6,
      marginBottom: 10,
    },

    plusPrice: {
      ...headlineFont,
      color: theme.heading,
      fontSize: variables.fontSizeXXLarge,
      lineHeight: variables.lineHeightXXXLarge,
    },

    // Gives a coin of 20 next to a name the 44 a finger needs, without moving
    // the name.
    plusCoinButton: {
      margin: -12,
      padding: 12,
    },

    plusCorner: {
      position: 'absolute',
      // Over the spinner of a page that's loading, which lies on 10.
      zIndex: 11,
    },

    plusCornerRight: {
      right: 8,
    },

    plusCornerLeft: {
      left: 12,
    },

    // The disc is 32, and what a finger has to hit is 44.
    plusCornerButton: {
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
      alignItems: 'center',
      justifyContent: 'center',
    },

    plusCornerDisc: {
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.cardBG,
    },

    plusBanner: {
      marginTop: 12,
      marginBottom: 10,
      marginHorizontal: 16,
      backgroundColor: theme.cardBG,
      borderRadius: variables.componentBorderRadiusLarge,
      overflow: 'hidden',
    },

    plusBannerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      padding: 16,
    },

    plusBannerTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
      fontSize: variables.fontSizeLarge,
      lineHeight: variables.lineHeightXLarge,
    },

    plusPalettePreview: {
      backgroundColor: theme.cardSoftBG,
      borderRadius: variables.componentBorderRadiusLarge,
      paddingVertical: 14,
      gap: PLUS_HERO_GAP,
    },

    plusPalettePreviewScale: {
      marginTop: 6,
      marginHorizontal: 14,
    },

    // In line with the preview, which is wider than the list of free ones.
    plusPalettes: {
      marginHorizontal: -4,
    },

    plusPaletteHeading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 20,
      marginBottom: 8,
    },

    plusPaletteCard: {
      backgroundColor: theme.cardBG,
      borderRadius: variables.componentBorderRadiusLarge,
      overflow: 'hidden',
    },

    plusPaletteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      minHeight: 56,
      paddingHorizontal: 14,
      paddingVertical: 8,
    },

    plusPaletteSwatches: {
      flexDirection: 'row',
      borderRadius: 6,
      overflow: 'hidden',
    },

    plusPaletteSwatch: {
      width: 22,
      height: 22,
    },

    plusRadioSelected: {
      borderWidth: 6,
      borderColor: theme.success,
    },

    // Between the name and the swatches, so those stay in one column with the
    // other rows. It's 14 of padding, the radio, a gap and five swatches away.
    plusPaletteEditPlace: {
      position: 'absolute',
      top: 0,
      bottom: 0,
      right: 156,
    },

    plusPaletteEdit: {
      flex: 1,
      width: variables.touchTargetSize,
      alignItems: 'center',
      justifyContent: 'center',
    },

    plusPaletteNameWithEdit: {
      paddingRight: 36,
    },

    plusPaletteBar: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 12,
      backgroundColor: theme.appBG,
      borderTopWidth: 1,
      borderTopColor: theme.separator,
      paddingTop: 12,
      paddingHorizontal: 20,
    },

    // As wide as its text on one line. When that leaves no room for the button,
    // the button goes under it and takes the whole line.
    plusPaletteBarText: {
      flexGrow: 100,
      flexShrink: 1,
      flexBasis: 'auto',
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

    // Covers the screen and closes a modal when pressed. Without a colour of its
    // own it would let the touch through to what's under it.
    transparentOverlay: {
      backgroundColor: theme.nearlyTransparent,
    },

    countBadge: {
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 4,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: theme.success,
    },

    countBadgeText: {
      fontSize: variables.countBadgeFontSize,
      fontWeight: '700',
      textAlign: 'center',
      color: theme.textOnBrand,
    },

    dateSelector: {
      padding: 16,
      rowGap: 12,
      borderRadius: variables.componentBorderRadiusLarge,
      borderWidth: 1,
      backgroundColor: theme.componentBG,
      borderColor: theme.border,
    },

    dateSelectorTitle: {
      fontWeight: '600',
    },

    dateSelectorButton: {
      minWidth: 96,
    },

    dateSelectorHeader: {
      height: 50,
      flexDirection: 'row',
      alignItems: 'center',
    },

    // Mirrors the trailing dropdown chevron (12px icon + ml1 4px) so the
    // month/year label is the true horizontal center of the header.
    dateSelectorHeaderSpacer: {
      width: 16,
    },

    dateSelectorOverview: {
      height: DATE_SELECTOR_WEEKS_HEIGHT + DATE_SELECTOR_DAY_HEIGHT,
    },

    dateSelectorWeeks: {
      height: DATE_SELECTOR_WEEKS_HEIGHT,
    },

    dateSelectorYear: {
      height: DATE_SELECTOR_YEAR_LABEL_HEIGHT + 4 * DATE_SELECTOR_MONTH_HEIGHT,
    },

    dateSelectorYearLabel: {
      height: DATE_SELECTOR_YEAR_LABEL_HEIGHT,
      justifyContent: 'flex-end',
      paddingHorizontal: 8,
      paddingBottom: 4,
    },

    dateSelectorMonthCell: {
      width: '33.33%',
      height: DATE_SELECTOR_MONTH_HEIGHT,
      justifyContent: 'center',
      alignItems: 'center',
    },

    dateSelectorMonth: {
      minWidth: 72,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
    },

    dateSelectorMonthSelected: {
      backgroundColor: theme.appColor,
    },

    foregroundBannerContainer: {
      position: 'absolute',
      left: 12,
      right: 12,
      zIndex: 1000,
    },

    qrCodePanel: {
      padding: variables.qrCodePanelPadding,
      borderRadius: 14,
      backgroundColor: theme.white,
    },

    // The quiet round button next to a yellow "Join" or "Accept".
    roundDeclineButton: {
      width: variables.componentSizeSmall,
      height: variables.componentSizeSmall,
      borderRadius: variables.componentSizeSmall / 2,
      backgroundColor: theme.buttonDefaultBG,
    },

    // The bar at the top of a full-screen photo, with its close button.
    photoModalBar: {
      height: 56,
      paddingHorizontal: 8,
      flexDirection: 'row',
      alignItems: 'center',
    },

    // Black in both themes, as the photo viewer is.
    photoCrop: {
      flex: 1,
      backgroundColor: theme.black,
    },

    photoCropStage: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },

    photoCropFooter: {
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
      paddingHorizontal: 20,
      paddingVertical: 16,
    },

    // An icon to tap, with all the room a finger needs.
    iconTouchTarget: {
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
      alignItems: 'center',
      justifyContent: 'center',
    },

    sessionPhotoViewerScale: {
      marginTop: 8,
      borderRadius: 3,
      overflow: 'hidden',
    },

    // Black in both themes, as a photo doesn't change with the theme.
    sessionPhotoViewerBackground: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: theme.black,
    },

    sessionPhotoViewerLoading: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 20,
    },

    // The day cells use React Native's own text. These two hold what
    // `@components/Text` would add: the app font for both texts and, for the
    // units, the line height of the normal size.
    sessionsCalendarDayText: {...FontUtils.fontFamily.platform.EXP_NEUE},

    sessionsCalendarDayUnitsText: {lineHeight: variables.fontSizeNormalHeight},

    // Same press dim as `PressableWithFeedback`, applied by the pressable's own
    // state instead of a per-cell animated opacity.
    sessionsCalendarDayPressed: {opacity: variables.pressDimValue},

    sessionsCalendarSkeletonTile: {
      width: variables.sessionsCalendarDaySize,
      height: variables.sessionsCalendarDaySize,
      borderRadius: variables.sessionsCalendarTileRadius,
      backgroundColor: theme.skeletonBase,
    },

    // A quiet line at the end of the friend list, under its border.
    friendListEndLine: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 20,
      paddingVertical: 12,
      gap: 12,
    },

    friendListSectionHeader: {
      minHeight: 36,
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingBottom: 6,
    },

    friendRequestsRow: {
      minHeight: 56,
      marginHorizontal: 12,
      marginVertical: 4,
      borderRadius: 12,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 8,
      gap: 10,
      backgroundColor: theme.cardSoftBG,
    },

    inviteAppDivider: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.border,
    },

    // Aspect ratios of the bundled 450px badge renders.
    inviteAppStoreBadge: {
      height: variables.storeBadgeHeight,
      aspectRatio: 450 / 133,
    },

    inviteGooglePlayBadge: {
      height: variables.storeBadgeHeight,
      aspectRatio: 450 / 132,
    },

    noFriendInfo: {
      width: '100%',
      maxWidth: 360,
    },

    // A 52 pt photo in a 72 pt row. `minHeight`, so larger system text grows the
    // row instead of clipping the status line.
    userOverviewRow: {
      minHeight: 72,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 10,
      gap: 14,
    },

    // The lines of text next to the photo, in a friend's row and a notification's.
    photoRowText: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },

    userOverviewStatusLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },

    filterPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 16,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'transparent',
      borderColor: theme.border,
    },

    filterPillSelected: {
      backgroundColor: theme.appColor,
      borderColor: theme.appColor,
    },

    drinkTypeChipRow: {
      flexDirection: 'row',
      columnGap: 6,
      paddingVertical: 2,
    },

    rangeSegmentedControl: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: 6,
      rowGap: 6,
    },

    rangeSegmentedControlPill: {
      minWidth: variables.touchTargetSize,
    },

    // Shared with its skeleton, so the swap to the real toolbar
    // doesn't shift the content below it.
    statsFilterToolbar: {
      paddingHorizontal: 16,
      paddingVertical: 8,
      rowGap: 8,
      borderBottomWidth: StyleSheet.hairlineWidth,
      backgroundColor: theme.appBG,
      borderBottomColor: theme.border,
    },

    statsFilterToolbarRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      columnGap: 8,
    },

    statsFilterToolbarToggles: {
      // Right-align Compare + Live only so their right edges sit flush.
      alignItems: 'flex-end',
      // MUST match RangeSegmentedControl's rowGap so a wrapped period row lines up
      // with the Live-only button on the second row.
      rowGap: 6,
    },

    statsFilterToolbarSkeletonRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      columnGap: 8,
    },

    statsFilterToolbarSkeletonRange: {
      flex: 1,
      height: 32,
    },

    topTabBar: {
      elevation: 0,
      shadowOpacity: 0,
      borderBottomWidth: StyleSheet.hairlineWidth,
      backgroundColor: theme.appBG,
      borderBottomColor: theme.border,
    },

    topTabBarIndicator: topTabBarIndicator(theme),

    topTabBarLabel: {
      fontSize: variables.topTabBarLabelFontSize,
      fontWeight: '600',
      textAlign: 'center',
    },

    dayOverviewAddButton: {
      position: 'absolute',
      right: 20,
      bottom: 20,
    },

    // The last result clears the add button.
    ownSessionSearchContent: {
      paddingBottom: 96,
    },

    dayOverviewSkeletonTile: {
      minHeight: 84,
      borderRadius: 8,
      backgroundColor: theme.cardBG,
    },

    // The code reads like the one under the QR code: big, spaced, centred.
    joinSessionCodeInput: {
      fontSize: variables.joinSessionCodeInputFontSize,
      letterSpacing: 4,
      textAlign: 'center',
    },

    // The card with a QR code to scan, for a session or a group.
    qrCodeCard: {
      width: '100%',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingTop: 20,
      paddingBottom: 24,
      borderWidth: 1,
      borderRadius: variables.componentBorderRadiusCard,
      backgroundColor: theme.cardBG,
      borderColor: theme.border,
    },

    // "Turn off" is small text, so its button gives a finger the room.
    nearbyHomeLineButton: {
      minHeight: 44,
      paddingHorizontal: 12,
      justifyContent: 'center',
    },

    sessionInviteResetRow: {
      minHeight: variables.touchTargetSize,
      justifyContent: 'center',
      paddingHorizontal: 16,
    },

    // Nearby friends on the live session's invite screen, a card like the one
    // with the code above it.
    sessionInviteNearbyRow: {
      width: '100%',
      overflow: 'hidden',
      borderWidth: 1,
      borderRadius: variables.componentBorderRadiusCard,
      borderColor: theme.border,
      backgroundColor: theme.cardBG,
    },

    inviteCodePass: {
      width: '100%',
      alignItems: 'center',
      borderWidth: 1,
      borderRadius: variables.componentBorderRadiusCard,
      overflow: 'hidden',
      backgroundColor: theme.cardBG,
      borderColor: theme.border,
    },

    inviteCodeBand: {
      width: '100%',
      height: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-around',
      overflow: 'hidden',
      backgroundColor: theme.appColor,
    },

    inviteCodeBandGlyph: {
      opacity: 0.18,
    },

    inviteCodeAvatarRing: {
      marginTop: -(
        variables.inviteCodeAvatarSize / 2 +
        variables.inviteCodeAvatarRing
      ),
      borderWidth: variables.inviteCodeAvatarRing,
      borderRadius:
        variables.inviteCodeAvatarSize / 2 + variables.inviteCodeAvatarRing,
      borderColor: theme.cardBG,
      backgroundColor: theme.cardBG,
    },

    inviteCodeAvatar: {
      width: variables.inviteCodeAvatarSize,
      height: variables.inviteCodeAvatarSize,
      borderRadius: variables.inviteCodeAvatarSize / 2,
    },

    inviteCodeQRPanel: {
      marginTop: 16,
      padding: variables.qrCodePanelPadding,
      borderRadius: 14,
    },

    inviteCodeLinkRow: {
      width: '100%',
      minHeight: variables.touchTargetSize,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      borderWidth: 1,
      borderRadius: 999,
      borderColor: theme.border,
    },

    // Same brand pill as DayOverviewScreen's edit toggle, widened for a label.
    addFriendsButton: {
      height: 36,
      paddingHorizontal: 14,
      borderRadius: 999,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: theme.appColor,
    },

    statisticsSkeletonTabBar: {
      flexDirection: 'row',
      borderBottomWidth: StyleSheet.hairlineWidth,
      backgroundColor: theme.appBG,
      borderBottomColor: theme.border,
    },

    statisticsSkeletonTabIndicator: {
      ...topTabBarIndicator(theme),
      width: '25%',
    },

    statisticsPlaceholderGap: {
      height: 16,
    },

    trendsTab: {
      flexGrow: 1,
      paddingHorizontal: 12,
      paddingBottom: 24,
    },

    drillDownSheet: {
      minHeight: 240,
      maxHeight: 560,
    },

    overviewEmptyTitle: {
      color: theme.successHover,
    },

    overviewHeroChart: {
      borderTopWidth: 1,
      borderTopColor: theme.border,
    },

    // The red dot beside a session that is live
    liveDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: theme.danger,
    },

    // Every chip is at least this wide, so the row overflows the card on a phone
    // and the chip cut off at the edge shows there is more to scroll to.
    liveSessionCardQuickAddWrapper: {
      minWidth: 80,
    },

    liveSessionCardQuickAdd: {
      backgroundColor: theme.buttonDefaultBG,
      borderRadius: 8,
    },

    kpiCard: {
      minHeight: 96,
    },

    kpiValue: {
      fontSize: variables.kpiValueFontSize,
      lineHeight: variables.kpiValueLineHeight,
    },

    miniLineChart: {
      borderRadius: 10,
    },

    barListTrack: {
      height: 8,
      borderRadius: 4,
      backgroundColor: theme.border,
      overflow: 'hidden',
    },

    barListFill: {
      height: '100%',
      borderRadius: 4,
    },

    barListValue: {
      width: 34,
    },

    distributionBar: {
      height: 12,
    },

    distributionBarTrack: {
      borderRadius: 6,
      backgroundColor: theme.border,
      overflow: 'hidden',
    },

    distributionBarLegendDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      marginRight: 4,
    },

    // The tap target over a week's bar
    trendLineWeek: {
      minWidth: variables.touchTargetSize,
    },

    hourPolar: {
      aspectRatio: 1,
    },

    chartLegend: {
      columnGap: 14,
      rowGap: 6,
    },

    chartLegendItem: {
      columnGap: 6,
    },

    chartLegendDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },

    weeklyTrendLegendBar: {
      width: 12,
      height: 10,
      borderRadius: 2,
    },

    weeklyTrendLegendLine: {
      width: 16,
      height: 2.5,
      borderRadius: 2,
    },

    weeklyTrendLegendDashes: {
      columnGap: 2,
    },

    weeklyTrendLegendDash: {
      width: 4,
      height: 2,
    },

    // The parts of a chart skeleton that don't shimmer (rings, grid lines, dense
    // cell grids) have the resting colour of the blocks that do, so every
    // skeleton reads as one colour family.
    chartSkeletonGridLine: {
      height: 1,
      width: '100%',
      backgroundColor: theme.skeletonBase,
    },

    chartSkeletonCalendarCell: {
      aspectRatio: 1,
      marginHorizontal: 1,
      borderRadius: 3,
      backgroundColor: theme.skeletonBase,
    },

    chartSkeletonHeatmapCell: {
      margin: 0.5,
      borderRadius: 2,
      backgroundColor: theme.skeletonBase,
    },

    chartSkeletonRing: {
      borderWidth: 1,
      borderColor: theme.skeletonBase,
    },

    // Fixed-width digits, so the text doesn't jitter as the seconds change.
    elapsedTime: {
      fontVariant: ['tabular-nums'],
    },

    // Painted on top of NavigationRoot but below SplashScreenHider (zIndex 20)
    // while the splash is up, so any one-frame mount lag in SplashScreenHider's
    // tree can never expose React Navigation's white appBG. Plain View only:
    // every JS-rendered child has its own first-paint lag, so the guard
    // contributes the color, not the logo. The native loadingView covers the
    // logo until SplashScreenHider catches up.
    splashGuard: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: theme.splashBG,
      zIndex: 19,
    },

    // One column for the body and the footer, so on a wide screen the buttons
    // line up with the text they act on.
    narrowColumn: {
      maxWidth: 420,
    },

    // A few people as overlapping photos (StackedAvatars).
    stackedAvatar: {
      borderWidth: variables.stackedAvatarBorderWidth,
      backgroundColor: theme.buttonDefaultBG,
      overflow: 'hidden',
    },

    // Groups (docs/groups.md): everything that only their screens and
    // components use, each key starting with `group`.

    // What's picked, of the groups or of the pictures.
    groupOptionPicked: {
      borderColor: theme.success,
      backgroundColor: theme.cardSoftBG,
    },

    groupTile: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.cardSoftBG,
    },

    // The group's page, its month, and starting a session with it
    // (docs/groups.md, 9.3 and 9.4).
    groupCard: {
      marginHorizontal: 16,
      padding: 12,
      borderRadius: variables.groupCardRadius,
      backgroundColor: theme.cardSoftBG,
    },

    // Two of these stand side by side, also in Czech and 320 wide.
    groupPageButton: {
      minHeight: variables.componentSizeMedium,
      paddingHorizontal: 16,
    },

    // A button in a card or at the end of a list, still as tall as a finger.
    groupCardButton: {
      minHeight: variables.touchTargetSize,
    },

    // One line that leads somewhere, across the page.
    groupPageLine: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },

    groupMonthRow: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: variables.groupMonthRowGap,
      paddingHorizontal: 16,
      paddingVertical: 8,
    },

    groupMonthPhoto: {
      width: variables.groupMonthPhotoSize,
      height: variables.groupMonthPhotoSize,
      borderRadius: variables.groupMonthPhotoSize / 2,
    },

    groupMonthUsual: {
      flexShrink: 0,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
    },

    // The user's own line about last month, under their name.
    groupMonthOwnBefore: {
      marginTop: -4,
      paddingBottom: 8,
      paddingRight: 16,
      paddingLeft:
        16 + variables.groupMonthPhotoSize + variables.groupMonthRowGap,
    },

    // Four fit in one row on a phone 393 wide.
    groupDrinks: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
      paddingHorizontal: 16,
      paddingTop: 2,
      paddingBottom: 8,
    },

    groupDrink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 32,
      paddingHorizontal: 9,
      borderRadius: 16,
      backgroundColor: theme.cardSoftBG,
    },

    // An action nobody is pushed to: a line of text, as tall as a finger.
    groupQuietLink: {
      alignSelf: 'center',
      justifyContent: 'center',
      minHeight: variables.touchTargetSize,
      paddingHorizontal: 16,
    },

    // One of the groups over the friend list, when inviting to a shared session.
    groupChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      maxWidth: 220,
      minHeight: variables.touchTargetSize,
      paddingLeft: 8,
      paddingRight: 14,
      borderWidth: 1,
      borderRadius: variables.touchTargetSize / 2,
      borderColor: theme.border,
    },

    // Groups on the Friends tab, and the screens for joining a group, inviting
    // to it, its people, its settings and its form (docs/groups.md, 4.1 to 4.7).
    groupInviteRowContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: variables.groupRowGap,
      minHeight: 72,
      paddingLeft: 16,
      paddingRight: 8,
      paddingVertical: 10,
    },

    // Starts where the invites' names do.
    groupInvitesMore: {
      minHeight: variables.touchTargetSize,
      justifyContent: 'center',
      paddingLeft: 16 + variables.avatarSizeMedium + variables.groupRowGap,
      paddingRight: 16,
    },

    // The names are wider than the tiles, so the space at the ends and between
    // the tiles is partly theirs: 16 and 14 from tile to edge and tile to tile.
    groupStrip: {
      gap: 2,
      paddingHorizontal: 10,
      paddingBottom: 8,
    },

    groupStripItem: {
      width: 72,
      alignItems: 'center',
      gap: 6,
    },

    groupStripName: {
      width: '100%',
      fontSize: variables.groupStripNameFontSize,
      lineHeight: variables.lineHeightNormal,
      textAlign: 'center',
    },

    // On the tile's corner. The ring is part of the width.
    groupStripSessionDot: {
      position: 'absolute',
      top: -2,
      right: -2,
      width: 16,
      height: 16,
      borderWidth: 2,
      borderRadius: 8,
      borderColor: theme.appBG,
      backgroundColor: theme.danger,
    },

    groupForm: {
      gap: 24,
    },

    // Six in a row: 44 each on a screen of 320, 4 apart.
    groupIcons: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      margin: -2,
    },

    groupIconCell: {
      width: '16.666%',
      padding: 2,
    },

    groupIcon: {
      width: '100%',
      aspectRatio: 1,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 2,
      borderRadius: 14,
      borderColor: theme.transparent,
    },

    groupIconEmoji: {
      fontSize: variables.groupIconEmojiSize,
      lineHeight: variables.groupIconEmojiLineHeight,
    },

    groupJoinText: {
      ...wordBreak.breakWord,
      textAlign: 'center',
      marginTop: 12,
    },

    // What goes to the end of the room, right above the actions.
    groupJoinEnd: {
      width: '100%',
      marginTop: 'auto',
    },

    // Inviting: the card with the code, and the link under it.
    groupInviteColumn: {
      gap: 20,
    },

    // Two buttons side by side, each half of the bar. Under each other when a
    // text needs more than its half.
    groupInviteActions: {
      height: 'auto',
      minHeight: variables.bottomTabHeight,
      flexWrap: 'wrap',
      gap: 8,
      paddingVertical: 12,
    },

    groupInviteAction: {
      flexGrow: 1,
      minWidth: '48.5%',
    },

    groupLinkRow: {
      minHeight: variables.touchTargetSize,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      borderWidth: 1,
      borderRadius: variables.touchTargetSize / 2,
      borderColor: theme.border,
    },

    // The members: one row per person, on a card.
    groupMemberRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      gap: 8,
    },

    groupMemberRowContent: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 8,
    },

    groupMemberTextAndButton: {
      flex: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: 12,
      rowGap: 8,
    },

    // As wide as there's room, but a name this short sends the button under it.
    groupMemberText: {
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: 104,
    },

    // The dots line up with the edge of the card.
    groupMemberMenuButton: {
      marginRight: -12,
    },

    // The settings, and picking one of several: rows on cards.
    groupSettingsCard: {
      marginHorizontal: variables.sectionMargin,
      marginBottom: 16,
      paddingVertical: 4,
      borderRadius: variables.componentBorderRadiusCard,
      backgroundColor: theme.cardBG,
      overflow: 'hidden',
    },

    groupSettingsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingHorizontal: 20,
      paddingVertical: 12,
      gap: variables.groupRowGap,
    },

    // The morning recap: the line and the sky

    // The beer glass, smaller, with its bottom where the full one has it.
    recapSmallBeerIcon: {
      transform: [{scale: 0.68}],
      transformOrigin: '50% 82%',
    },

    // Centred, because on a small phone it's a little wider than the texts.
    recapLine: {
      height: variables.recapLineHeight,
      alignSelf: 'center',
    },

    recapLineAxis: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: variables.recapLineCenter,
      height: 1,
      backgroundColor: theme.border,
    },

    recapLineHour: {
      position: 'absolute',
      top: variables.recapLineCenter,
      width: 28,
      height: 40,
      marginLeft: -14,
      alignItems: 'center',
    },

    recapLineHourTick: {
      width: 1,
      height: 5,
      backgroundColor: theme.border,
    },

    recapLineHourText: {
      position: 'absolute',
      top: 26,
      fontSize: variables.recapHourFontSize,
      lineHeight: variables.recapHourLineHeight,
      fontVariant: ['tabular-nums'],
      textAlign: 'center',
      color: theme.icon,
    },

    // Rounded where the asked stretch begins. An open one runs off the end.
    recapLineBand: {
      position: 'absolute',
      top: 0,
      height: 2 * variables.recapLineCenter,
      borderTopLeftRadius: 20,
      borderBottomLeftRadius: 20,
      overflow: 'hidden',
    },

    recapLineBandSmall: {
      top: 2,
      height: 2 * variables.recapLineCenter - 4,
    },

    recapLineBandClosed: {
      borderTopRightRadius: 20,
      borderBottomRightRadius: 20,
    },

    recapLineSpan: {
      position: 'absolute',
      top: variables.recapLineCenter - 1,
      height: 3,
      borderRadius: 2,
      backgroundColor: theme.icon,
    },

    recapLineCap: {
      position: 'absolute',
      right: 0,
      top: -6,
      width: variables.recapCapWidth,
      height: 15,
      borderRadius: 2,
      backgroundColor: theme.text,
    },

    // The marker the opening moves along the line.
    recapLineHead: {
      position: 'absolute',
      left: 0,
      top: -4,
      width: 2,
      height: 48,
      marginLeft: -1,
      borderRadius: 1,
      backgroundColor: theme.recapAccent,
    },

    recapMarkDisc: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: theme.border,
    },

    recapMarkDiscCurrent: {
      backgroundColor: theme.appColor,
    },

    // Added today and not saved yet. Filled, so the line doesn't run through it.
    recapMarkDiscAdded: {
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: theme.recapAccent,
      backgroundColor: theme.recapNight,
    },

    recapMarkDiscAddedSmall: {
      borderWidth: 1,
    },

    recapMarkDot: {
      position: 'absolute',
      left: '50%',
      top: '50%',
      width: 6,
      height: 6,
      marginLeft: -3,
      marginTop: -3,
      borderRadius: 3,
      backgroundColor: theme.icon,
    },

    recapMarkDotAdded: {
      backgroundColor: theme.recapAccent,
    },

    recapMarkText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.recapMarkFontSize,
      lineHeight: variables.recapMarkLineHeight,
      fontVariant: ['tabular-nums'],
      textAlign: 'center',
      color: theme.text,
    },

    recapMarkTextSmall: {
      fontSize: variables.recapMarkSmallFontSize,
    },

    // The morning recap: the frame, the walk and the summary

    recapBody: {
      flex: 1,
      paddingHorizontal: variables.recapBodyMargin,
      paddingBottom: variables.recapBodyMargin,
    },

    recapBodyNarrow: {
      paddingHorizontal: variables.recapBodyMarginSmall,
      paddingBottom: variables.recapBodyMarginSmall,
    },

    recapRoom: {
      flexGrow: 1,
      minHeight: variables.recapMinHeight,
    },

    recapHeaderBar: {
      flexDirection: 'row',
      alignItems: 'center',
      height: variables.recapHeaderBarHeight,
      marginTop: 10,
      marginBottom: 4,
      // The cross stands in the middle of a box a finger can hit, and the box
      // reaches past the texts.
      marginRight: -12,
    },

    recapHeaderButton: {
      width: variables.touchTargetSize,
      height: variables.touchTargetSize,
      alignItems: 'center',
      justifyContent: 'center',
    },

    recapHeaderBack: {
      marginLeft: -14,
    },

    recapHeaderTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeXXLarge,
      lineHeight: variables.recapTitleLineHeight,
      color: theme.text,
    },

    recapHeaderLine: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      columnGap: 4,
      marginTop: 4,
    },

    // The small text of the recap: under the title, the clock and a question.
    // It takes the focus for screen readers when a step begins, and the browser
    // would draw a ring around it.
    recapHeading: addOutlineWidth(theme, {}, 0),

    recapNote: {
      fontSize: variables.fontSizeLabel,
      lineHeight: variables.lineHeightLarge,
      color: theme.textSupporting,
    },

    recapNoteStrong: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      color: theme.text,
    },

    recapHeaderEndFlash: {
      color: theme.recapAccent,
    },

    recapLineSpace: {
      marginTop: 20,
    },

    recapLineSpaceShort: {
      marginTop: 14,
    },

    recapCue: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingBottom: 8,
    },

    recapCueDisc: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      height: variables.recapDiscSize,
      minWidth: variables.recapDiscSize,
      paddingHorizontal: 15,
      borderRadius: variables.recapDiscSize / 2,
      backgroundColor: theme.hoverComponentBG,
    },

    recapCueDiscShort: {
      height: variables.recapDiscSizeShort,
      minWidth: variables.recapDiscSizeShort,
      paddingHorizontal: 11,
    },

    recapClock: {
      flexDirection: 'row',
      justifyContent: 'center',
      marginTop: 14,
    },

    recapClockText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.recapClockFontSize,
      lineHeight: variables.recapClockLineHeight,
      textAlign: 'center',
      color: theme.text,
    },

    recapClockTextSmall: {
      fontSize: variables.recapClockFontSizeSmall,
      lineHeight: variables.recapClockLineHeightSmall,
    },

    recapCueLabel: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      marginTop: 6,
      fontSize: variables.fontSizeh2,
      lineHeight: variables.recapHeadingLineHeight,
      textAlign: 'center',
      color: theme.text,
    },

    recapCueLine: {
      marginTop: 4,
      textAlign: 'center',
    },

    // The opening draws every digit of a place of the clock in that place,
    // and shows one of them.
    recapClockDigitLayer: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
    },

    // The same for the texts of the count. Wider than the one that takes up
    // room, so that a longer text isn't broken in two.
    recapCueCountLayer: {
      position: 'absolute',
      top: 0,
      left: '-50%',
      right: '-50%',
      alignItems: 'center',
    },

    // A screen reader's text on the web, which reads changes out of the page.
    recapAnnouncement: {
      position: 'absolute',
      width: 1,
      height: 1,
      overflow: 'hidden',
      opacity: 0,
    },

    // As high as the space it has, so the chips can give way. Only when even
    // the lowest chips don't fit does it get higher and scroll
    // (`recapQuestionMinHeight`).
    recapQuestion: {
      flex: 1,
      justifyContent: 'center',
      paddingTop: 10,
      paddingBottom: 12,
    },

    recapQuestionShort: {
      paddingTop: 6,
      paddingBottom: 4,
    },

    recapQuestionTitle: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.fontSizeXLarge,
      lineHeight: variables.recapQuestionLineHeight,
      color: theme.text,
    },

    recapQuestionTitleNarrow: {
      fontSize: variables.fontSizeh2,
      lineHeight: variables.recapHeadingLineHeight,
    },

    // The hint and the reason a drink doesn't fit lie on top of each other, so
    // swapping one for the other moves nothing.
    recapQuestionHint: {
      flexDirection: 'row',
      width: '100%',
      marginTop: 4,
      marginBottom: 14,
    },

    recapQuestionHintShort: {
      marginBottom: 10,
    },

    recapQuestionHintText: {
      width: '100%',
    },

    recapQuestionHintOver: {
      marginLeft: '-100%',
    },

    recapQuestionGrid: {
      width: '100%',
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: variables.recapGridHeight,
      minHeight: variables.recapGridMinHeight,
      maxHeight: variables.recapGridMaxHeight,
      gap: variables.recapGridGap,
    },

    recapQuestionGridShort: {
      flexBasis: variables.recapGridHeightShort,
      minHeight: variables.recapGridMinHeightShort,
    },

    recapQuestionGridRow: {
      flex: 1,
      flexDirection: 'row',
      gap: variables.recapGridGap,
    },

    recapQuestionOther: {
      width: '100%',
      height: variables.recapRowHeight,
      marginTop: variables.recapGridGap,
    },

    recapDrinkChip: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingTop: 10,
      borderRadius: 12,
      backgroundColor: theme.buttonDefaultBG,
    },

    recapDrinkChipShort: {
      gap: 4,
      paddingTop: 6,
    },

    recapDrinkChipFlat: {
      flexDirection: 'row',
      gap: 8,
      paddingTop: 0,
    },

    recapDrinkChipName: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.recapChipNameFontSize,
      lineHeight: variables.recapChipNameLineHeight,
      textAlign: 'center',
      color: theme.text,
    },

    recapDrinkChipNameNarrow: {
      fontSize: variables.recapChipNameFontSizeSmall,
    },

    recapDrinkChipPlus: {
      position: 'absolute',
      top: 6,
      right: 6,
      width: variables.recapBadgeSize,
      height: variables.recapBadgeSize,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: variables.recapBadgeSize / 2,
      backgroundColor: theme.hoverComponentBG,
    },

    recapDrinkChipCount: {
      position: 'absolute',
      top: 6,
      left: 6,
      minWidth: variables.recapBadgeSize,
      height: variables.recapBadgeSize,
      alignItems: 'center',
      paddingHorizontal: 6,
      borderRadius: variables.recapBadgeSize / 2,
      backgroundColor: theme.appColor,
    },

    recapDrinkChipBadgeFlat: {
      top: 11,
    },

    recapDrinkChipCountText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.recapBadgeFontSize,
      lineHeight: variables.recapBadgeLineHeight,
      color: theme.textOnBrand,
    },

    // Always there and always this high, whatever has been added.
    recapTokens: {
      width: '100%',
      height: variables.recapRowHeight,
      marginTop: 8,
      flexGrow: 0,
      flexShrink: 0,
    },

    recapTokensShort: {
      marginTop: 6,
    },

    recapTokensContent: {
      flexGrow: 1,
      alignItems: 'center',
      gap: variables.recapTokenGap,
    },

    recapToken: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      height: variables.recapRowHeight,
      borderWidth: 1.5,
      borderStyle: 'dashed',
      borderColor: theme.recapAccent,
      borderRadius: variables.recapRowHeight / 2,
    },

    recapTokenText: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      fontSize: variables.recapTokenFontSize,
      lineHeight: variables.recapTokenLineHeight,
      color: theme.text,
    },

    recapSummary: {
      flex: 1,
      justifyContent: 'center',
      paddingTop: 12,
      paddingBottom: 8,
    },

    recapSummaryShort: {
      paddingTop: 6,
      paddingBottom: 6,
    },

    recapSummaryTotal: {
      ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
      marginTop: 6,
      fontSize: variables.fontSizeXXLarge,
      lineHeight: variables.recapTitleLineHeight,
      color: theme.text,
    },

    recapSummaryTotalShort: {
      marginTop: 2,
      fontSize: variables.recapTotalFontSizeShort,
      lineHeight: variables.recapTotalLineHeightShort,
    },

    // Only the two lists in it shrink and scroll. The end stays below them.
    recapSummaryCard: {
      flexShrink: 1,
      marginTop: 16,
      borderRadius: 12,
      backgroundColor: theme.cardSoftBG,
      overflow: 'hidden',
    },

    recapSummaryCardShort: {
      marginTop: 10,
    },

    recapSummaryLists: {
      flexShrink: 1,
      minHeight: variables.recapRowHeight,
    },

    recapSummaryListsScroll: {
      flexGrow: 0,
      flexShrink: 1,
    },

    recapSummaryFade: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: variables.recapListFadeHeight,
    },

    recapSummaryRow: {
      flexDirection: 'row',
      gap: 12,
      padding: 12,
    },

    recapSummaryRowShort: {
      paddingVertical: 7,
    },

    recapSummaryRowBorder: {
      borderTopWidth: 1,
      borderColor: theme.hoverComponentBG,
    },

    recapSummaryRowLabel: {
      width: 104,
    },

    recapSummaryRowLabelNarrow: {
      width: 88,
    },

    recapSummarySaving: {
      marginTop: 12,
    },

    recapSummarySavingShort: {
      marginTop: 8,
    },

    recapFooter: {
      gap: 4,
    },

    recapFooterFlatButton: {
      minHeight: variables.recapRowHeight,
      backgroundColor: 'transparent',
    },

    recapNotice: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
    },
  }) satisfies StaticStyles;

const dynamicStyles = (theme: ThemeColors) =>
  ({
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

    // Grows the bar by what it pads, so the tabs keep their height.
    // How far past its place a replay's stepping number and the words beside
    // it may reach: the free room before the first drink count, and a pixel so
    // that the settled ones, which fit exactly, are never taken not to fit.
    sessionNumberSteppedRoom: (room: number) =>
      ({
        right: -(room + 1),
      }) satisfies ViewStyle,

    bottomTabBarInset: (bottomInset: number) =>
      ({
        height: variables.bottomTabHeight + bottomInset,
        paddingBottom: bottomInset,
      }) satisfies ViewStyle,

    bottomTabBarLabel: (isSelected: boolean) =>
      ({
        ...FontUtils.fontFamily.platform.EXP_NEUE,
        fontSize: variables.fontSizeSmall,
        textAlign: 'center',
        lineHeight: variables.bottomTabBarLabelLineHeight,
        height: 16,
        ...spacing.mt1Half,
        color: isSelected ? theme.text : theme.textSupporting,
        fontWeight: isSelected
          ? FontUtils.fontWeight.bold
          : FontUtils.fontWeight.normal,
      }) satisfies TextStyle,

    centeredModalStyles: (
      isSmallScreenWidth: boolean,
      isFullScreenWhenSmall: boolean,
    ) =>
      ({
        borderWidth: isSmallScreenWidth && !isFullScreenWhenSmall ? 1 : 0,
        marginHorizontal: isSmallScreenWidth ? 0 : 20,
      }) satisfies ViewStyle,

    colorSchemeStyle: (colorScheme: ColorScheme) => ({colorScheme}),

    createMenuPositionSidebar: (windowHeight: number) =>
      ({
        horizontal: 18,
        // Menu should be displayed 12px above the floating action button.
        // To achieve that sidebar must be moved by: distance from the bottom of the sidebar to the fab (variables.fabBottom) + fab height (variables.componentSizeLarge) + distance above the fab (12px)
        vertical:
          windowHeight -
          (variables.fabBottom + variables.componentSizeLarge + 12),
      }) satisfies AnchorPosition,

    distributionBarSegment: (value: number, color: string) =>
      ({
        flexGrow: value,
        flexBasis: 0,
        backgroundColor: color,
      }) satisfies ViewStyle,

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

    sessionUnitCountText: (color: CalendarColors) =>
      ({
        color,
        ...FontUtils.fontFamily.platform.EXP_NEUE_BOLD,
        fontSize: variables.sessionUnitCountFontSize,
      }) satisfies TextStyle,

    sessionUnitsScaleSegmentFilled: (color: string, edge: string) =>
      ({
        borderColor: edge,
        backgroundColor: color,
      }) satisfies ViewStyle,

    // What marks the tab on screen. It lies behind the first tab, as wide as
    // one, and slides over to the others.
    sessionTabMark: (tabCount: number) =>
      ({
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: 0,
        right: `${(100 * (tabCount - 1)) / tabCount}%`,
        marginRight: ((tabCount - 1) * variables.sessionTabsGap) / tabCount,
        borderRadius: 10,
        backgroundColor: theme.buttonDefaultBG,
      }) satisfies ViewStyle,

    sessionNightLeft: (x: number) => ({left: x}) satisfies ViewStyle,

    // A level of a timed night's line, with the outline that makes it show
    // against the card, as a block of the bar has.
    sessionNightLevel: (
      x: number,
      width: number,
      color: string,
      edge: string,
    ) =>
      ({
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: x,
        width,
        borderWidth: 1,
        borderColor: edge,
        backgroundColor: color,
      }) satisfies ViewStyle,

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

    maintenanceBeaverImage: (smallerScreenSize: number) =>
      ({
        width: smallerScreenSize * 0.75,
        height: smallerScreenSize * 0.75,
        borderRadius: 12,
      }) satisfies ViewStyle,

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

    OnboardingNavigatorInnerView: (shouldUseNarrowLayout: boolean) =>
      ({
        width: shouldUseNarrowLayout ? variables.onboardingModalWidth : '100%',
        height: shouldUseNarrowLayout
          ? variables.onboardingModalHeight
          : '100%',
        maxHeight: '100%',
        borderRadius: shouldUseNarrowLayout ? 16 : 0,
        overflow: 'hidden',
      }) satisfies ViewStyle,

    sessionColorMarker: (sessionColor: CalendarColors) =>
      ({
        height: variables.sessionColorMarkerSize,
        width: variables.sessionColorMarkerSize,
        alignSelf: 'center',
        backgroundColor: sessionColor,
      }) satisfies ViewStyle,

    sessionDrinksInputContainer: (activeBackground: string | null) =>
      ({
        backgroundColor: activeBackground ?? theme.cardBG,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: variables.borderRadiusSmall,
        width: variables.sessionDrinksInputWindowSize,
        height: variables.sessionDrinksInputWindowSize,
      }) satisfies ViewStyle,

    // A label's place around a plot, which is only known once it's drawn.
    statsAxisLabel: (left: number, top: number, width?: number) =>
      ({
        position: 'absolute',
        left,
        top,
        width,
      }) satisfies ViewStyle,

    statsSwatch: (fill: string, edge: string) =>
      ({
        width: 10,
        height: 10,
        borderRadius: 3,
        borderWidth: 1,
        backgroundColor: fill,
        borderColor: edge,
      }) satisfies ViewStyle,

    statsDaysBarPart: (count: number, fill: string, edge: string) =>
      ({
        flexGrow: count,
        flexBasis: 0,
        minWidth: 4,
        borderWidth: 1,
        backgroundColor: fill,
        borderColor: edge,
      }) satisfies ViewStyle,

    // Its length against the longest one, 0 to 1.
    statsDrinkBar: (part: number) =>
      ({
        width: `${part * 100}%`,
        minWidth: 6,
        height: 6,
        marginTop: 4,
        borderRadius: 3,
        backgroundColor: theme.chartInk,
      }) satisfies ViewStyle,

    // The rows of a sheet, which end above the home indicator but scroll under it.
    statsSheetList: (safeAreaPadding: number) =>
      ({
        paddingBottom: safeAreaPadding + 12,
      }) satisfies ViewStyle,

    singleLineTextInput: (height: number | undefined, lineHeight?: number) =>
      ({
        height,
        lineHeight,
      }) satisfies TextStyle,

    switchThumbTransformation: (translateX: AnimatableNumericValue) =>
      ({
        transform: [{translateX}],
      }) satisfies ViewStyle,

    textInputLabelTransformation: (
      translateY: AnimatableNumericValue,
      translateX: AnimatableNumericValue,
      scale: AnimatableNumericValue,
    ) =>
      ({
        transform: [{translateY}, {translateX}, {scale}],
      }) satisfies TextStyle,

    // The ring around one of a few overlapping photos, in the colour behind them.
    stackedAvatarRing: (size: number, ringColor: string) =>
      ({
        borderRadius: size / 2 + variables.stackedAvatarBorderWidth,
        borderColor: ringColor,
      }) satisfies ViewStyle,

    // Rows of tiles in an ad's picture, or the tiles of one row.
    plusAdTiles: (gap: number, isRow: boolean) =>
      ({
        flexDirection: isRow ? 'row' : 'column',
        gap,
      }) satisfies ViewStyle,

    // Around a tile of this radius, with the border's own width added.
    plusLimitSheetTileRadius: (tileRadius: number) =>
      ({borderRadius: tileRadius + 3}) satisfies ViewStyle,

    // The room the page's picture takes once it's scaled down to fit.
    plusPagePicture: (width: number, height: number, scale: number) =>
      ({
        width,
        height,
        transform: [{scale}],
        transformOrigin: 'top center',
      }) satisfies ViewStyle,

    groupTileSize: (size: number) =>
      ({
        width: size,
        height: size,
        borderRadius: size * variables.groupTileRadiusRatio,
      }) satisfies ViewStyle,

    groupTileText: (size: number) =>
      ({
        fontSize: size * variables.groupTileFontRatio,
        lineHeight: size * variables.groupTileLineHeightRatio,
      }) satisfies TextStyle,

    // The morning recap: the line and the sky

    recapLineLeft: (x: number) => ({left: x}) satisfies ViewStyle,

    // It starts at the line's left end. Its place comes from a transform.
    recapMark: (width: number, size: number) =>
      ({
        position: 'absolute',
        left: 0,
        top: variables.recapLineCenter - size / 2,
        width,
        height: size,
      }) satisfies ViewStyle,

    // The morning recap: the frame, the walk and the summary

    /** One character of the clock. Its width doesn't depend on the digit. */
    recapClockCell: (width: number) =>
      ({width, alignItems: 'center'}) satisfies ViewStyle,

    recapQuestionMinHeight: (minHeight: number) =>
      ({minHeight}) satisfies ViewStyle,
  }) satisfies DynamicStyles;

// Styles that can't go through StyleSheet.create. Each group says why.
const plainStyles = (theme: ThemeColors) =>
  ({
    // These set a shadow or an outline on something that can have the focus. On
    // web the page has a rule for the focus ring (web/index.html) that beats a
    // created style, so the ring would replace the shadow, or show where it
    // doesn't today.
    boxShadowNone: {
      boxShadow: 'none',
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
      boxShadow: shadows.devMenuButton,
    },

    // The style before it holds the modal's margins, one per side. On web a
    // created `margin` loses to those.
    modalKeyboardAvoidingView: {
      margin: 0,
    },

    floatingActionButton: {
      backgroundColor: theme.appColor,
      height: variables.floatingActionButtonSize,
      width: variables.floatingActionButtonSize,
      borderRadius: variables.floatingActionButtonSize / 2,
      alignItems: 'center',
      justifyContent: 'center',
      // A `boxShadow` string is the established pattern here (see
      // boxShadowNone) and renders on iOS, Android, and web under RN 0.81.
      boxShadow: shadows.floatingActionButton,
    },

    noSelect: {
      boxShadow: 'none',
      outlineWidth: 0,
    },

    // The whole banner is a button, so its shadow has to beat the focus ring.
    foregroundBanner: {
      borderRadius: 12,
      borderWidth: StyleSheet.hairlineWidth,
      paddingHorizontal: 16,
      paddingVertical: 12,
      shadowOffset: {width: 0, height: 2},
      shadowOpacity: 0.15,
      shadowRadius: 8,
      elevation: 6,
      backgroundColor: theme.cardBG,
      borderColor: theme.border,
      shadowColor: theme.shadow,
    },

    sessionFeedFloatingButton: {
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 1,
      gap: 8,
      height: variables.touchTargetSize,
      borderWidth: 1,
      borderRadius: variables.touchTargetSize / 2,
      borderColor: theme.border,
      backgroundColor: theme.appBG,
      boxShadow: shadows.sessionFeedFloatingButton,
    },

    // As a created style it would log a warning on web each time the app starts:
    // `textShadow*` is deprecated there. iOS and Android don't support the single
    // `textShadow` that web asks for.
    shadowStrong: {
      textShadowColor: theme.shadow,
      textShadowOffset: {width: 1, height: 1},
      textShadowRadius: 8,
      elevation: 5,
      zIndex: 1,
    },

    // These are styles of HTML elements, not of React Native views.
    googleSignInOverlay: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      opacity: 0,
    },

    webViewFrame: {
      flex: 1,
      width: '100%',
      height: '100%',
      border: 0,
    },

    // Web only: the height has to go again after `singleLineTextInput`.
    singleLineTextInputMobileChrome: {
      boxSizing: 'content-box',
      height: undefined,
      ...overflow.overflowAuto,
    },

    textInputDesktop: addOutlineWidth(theme, {}, 0),

    // The browser's rules for a filled-in field would beat a created style.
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

    // On web a plain object can't say box-none, so this does nothing there. As a
    // created style it would let clicks through.
    pointerEventsBoxNone,

    // A group of styles, not a style.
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
  }) satisfies Styles;

const styles = (theme: ThemeColors) =>
  ({
    ...staticStyles(theme),
    ...dynamicStyles(theme),
    ...plainStyles(theme),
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
