import type {ValueOf} from 'type-fest';
import type CONST from '@src/CONST';
import type {ColorScheme, StatusBarStyle} from '..';

type Color = string;

type ThemePreference = ValueOf<typeof CONST.THEME>;
type ThemePreferenceWithoutSystem = Exclude<
  ThemePreference,
  typeof CONST.THEME.SYSTEM
>;

type ThemeColors = {
  // Figma keys
  appBG: Color;
  splashBG: Color;
  highlightBG: Color;
  /** A softer card fill, a touch closer to `appBG` than `highlightBG`. */
  cardSoftBG: Color;
  calendarRangeBG: Color;
  darkBG: Color;
  appColor: Color;
  border: Color;
  borderLighter: Color;
  borderFocus: Color;
  icon: Color;
  iconMenu: Color;
  iconHovered: Color;
  iconSuccessFill: Color;
  textSupporting: Color;
  text: Color;
  link: Color;
  linkHover: Color;
  buttonDefaultBG: Color;
  buttonHoveredBG: Color;
  buttonPressedBG: Color;
  danger: Color;
  dangerHover: Color;
  dangerPressed: Color;
  warning: Color;
  success: Color;
  successHover: Color;
  successPressed: Color;
  add: Color;
  addHover: Color;
  addPressed: Color;
  transparent: Color;
  searchBarBG: Color;

  // Additional keys
  overlay: Color;
  inverse: Color;
  shadow: Color;
  componentBG: Color;
  hoverComponentBG: Color;
  heading: Color;
  textLight: Color;
  textDark: Color;
  textOnBrand: Color;
  textReversed: Color;
  textMutedReversed: Color;
  textError: Color;
  offline: Color;
  cardBG: Color;
  /** Marks of a chart that don't stand for a session colour. At least 3:1 on `cardBG`, and so is the next one. */
  chartInk: Color;
  /** What a chart compares with, paler than the ink. */
  chartComparison: Color;
  spinner: Color;
  placeholderText: Color;
  checkBox: Color;
  badgeAdHoc: Color;
  badgeAdHocHover: Color;
  tooltipHighlightBG: Color;
  skeletonBase: Color;
  skeletonHighlight: Color;
  white: Color;
  black: Color;
  /** Behind the picture at the top of a confirmation. */
  confirmImageBG: Color;
  /** A thin line inside a card, or over a footer that stays put. */
  separator: Color;
  /**
   * A small shape in the brand's yellow. On a light ground the yellow can't be
   * made out, so there it's the text colour.
   */
  brandInk: Color;
  /** The weekly trend line, darker than the bars under it. */
  chartTrendLine: Color;
  /** Can't be seen, but a view with it catches touches. */
  nearlyTransparent: Color;
  /** Google's guidelines set these two for their button on white. */
  googleButtonBorder: Color;
  googleButtonText: Color;

  // Whatever lies on a photo. The same in both themes, because the photo
  // doesn't change with them. Text and icons on one are `white`.
  /** What darkens a photo under text. Each use sets its own opacity. */
  photoScrim: Color;
  /** What the edge of a session's strip is moved toward to show on `photoScrim`. */
  photoScaleEdge: Color;

  // The morning recap
  /** The top of the night sky, which fades down into `appBG`. */
  recapNight: Color;
  /** The morning sky over it, which fades out on its way down. */
  recapDawn: Color;
  /** The accent as a line, a ring or text. Where it fills something, use `appColor`. */
  recapAccent: Color;

  PAGE_THEMES: Record<
    string,
    {backgroundColor: Color; statusBarStyle: StatusBarStyle}
  >;

  // Status bar and scroll bars need to adapt their theme based on the active user theme for good contrast
  // Therefore, we need to define specific themes for these elements
  // e.g. the StatusBar displays either "light-content" or "dark-content" based on the theme
  statusBarStyle: StatusBarStyle;
  colorScheme: ColorScheme;
};

export {
  type ThemePreference,
  type ThemePreferenceWithoutSystem,
  type ThemeColors,
  type Color,
};
