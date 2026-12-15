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
  iconDark: Color;
  iconMenu: Color;
  iconHovered: Color;
  iconMenuHovered: Color;
  iconSuccessFill: Color;
  iconReversed: Color;
  textSupporting: Color;
  text: Color;
  syntax: Color;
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
  signInPage: Color;
  darkSupportingText: Color;
  searchBarBG: Color;

  // Additional keys
  overlay: Color;
  inverse: Color;
  shadow: Color;
  componentBG: Color;
  hoverComponentBG: Color;
  activeComponentBG: Color;
  signInSidebar: Color;
  sidebar: Color;
  sidebarHover: Color;
  heading: Color;
  textLight: Color;
  textDark: Color;
  textOnBrand: Color;
  textReversed: Color;
  textBackground: Color;
  textMutedReversed: Color;
  textError: Color;
  offline: Color;
  modalBackground: Color;
  safeAreaBackground: Color;
  cardBG: Color;
  cardBorder: Color;
  spinner: Color;
  unreadIndicator: Color;
  placeholderText: Color;
  heroCard: Color;
  uploadPreviewActivityIndicator: Color;
  checkBox: Color;
  imageCropBackgroundColor: Color;
  fallbackIconColor: Color;
  badgeAdHoc: Color;
  badgeAdHocHover: Color;
  tooltipHighlightBG: Color;
  tooltipHighlightText: Color;
  tooltipSupportingText: Color;
  tooltipPrimaryText: Color;
  skeletonBase: Color;
  skeletonHighlight: Color;
  QRLogo: Color;
  white: Color;
  transparentWhite: Color;

  // Whatever lies on a photo. The same in both themes, because the photo
  // doesn't change with them. Text and icons on one are `white`.
  /** What darkens a photo under text. Each use sets its own opacity. */
  photoScrim: Color;
  /** An empty step of the units scale on a photo. */
  photoScaleTrack: Color;
  /** What the edge of a filled step is moved toward to show on `photoScrim`. */
  photoScaleEdge: Color;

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
