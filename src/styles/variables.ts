import {PixelRatio} from 'react-native';

/**
 * Calculate the fontSize, lineHeight and padding when the device font size is changed, In most cases users do not change their device font size so PixelRatio.getFontScale() = 1 and this
 * method always returns the defaultValue (first param). When the device font size increases/decreases, the PixelRatio.getFontScale() value increases/decreases as well.
 * This means that if you have text and its 'fontSize' is 19, the device font size changed to the 5th level on the iOS slider and the actual fontSize is 19 * PixelRatio.getFontScale()
 * = 19 * 1.11 = 21.09. Since we are disallowing font scaling we need to calculate it manually. We calculate it with: PixelRatio.getFontScale() * defaultValue > maxValue ? maxValue :
 * defaultValue * PixelRatio.getFontScale() This means that the fontSize is increased/decreased when the device font size changes up to maxValue (second param)
 */
function getValueUsingPixelRatio(
  defaultValue: number,
  maxValue: number,
): number {
  return PixelRatio.getFontScale() * defaultValue > maxValue
    ? maxValue
    : defaultValue * PixelRatio.getFontScale();
}

// What the session screen's add panel is stacked from, bottom up.
const addDrinkPanelBottomPadding = 16;
const addDrinkPanelGap = 10;
const addDrinkButtonHeight = 66;
const servingStepperHeight = 74;

export default {
  bottomTabHeight: 72,
  contentHeaderHeight: getValueUsingPixelRatio(72, 100),
  componentSizeSmall: getValueUsingPixelRatio(28, 32),
  sessionsCalendarDaySize: 44,
  sessionsCalendarTileRadius: 10,
  sessionsCalendarDayLabelFontSize: 10,
  periodHeaderNavButtonSize: 32,
  componentSizeNormal: 40,
  componentSizeMedium: 48,
  componentSizeLarge: 52,
  spacing2: 8,
  componentBorderRadius: 8,
  componentBorderRadiusSmall: 4,
  componentBorderRadiusMedium: 6,
  componentBorderRadiusNormal: 8,
  componentBorderRadiusLarge: 16,
  componentBorderRadiusXLarge: 24,
  componentBorderRadiusCard: 20,
  appModalAppIconSize: 48,
  buttonBorderRadius: 100,
  borderRadiusSmall: 8,
  avatarSizeXLarge: 100,
  avatarSizeLarge: 70,
  avatarSizeMedium: 52,
  avatarSizeNormal: 40,
  avatarSizeSmallNormal: 32,
  avatarSizeSmall: 28,
  avatarSizeSmaller: 24,
  avatarSizeSubscript: 20,
  fabBottom: 25,
  fontSizeSmall: getValueUsingPixelRatio(11, 17),
  fontSizeExtraSmall: 9,
  fontSizeLabel: getValueUsingPixelRatio(13, 19),
  // The line over a card's headline that says it's an ad.
  fontSizePlusAdLabel: getValueUsingPixelRatio(12, 18),
  fontSizeNormal: getValueUsingPixelRatio(15, 21),
  fontSizeLarge: getValueUsingPixelRatio(17, 19),
  fontSizeHero: 36,
  fontSizeh2: 19,
  fontSizeXLarge: 22,
  fontSizeXXLarge: 28,
  fontSizeXXXLarge: 32,
  fontSizeNormalHeight: getValueUsingPixelRatio(20, 28),
  fontSizeSignInHeroXSmall: 26,
  fontSizeSignInHeroBody: 20,
  iconSizeExtraSmall: 12,
  iconSizeSmall: 16,
  iconSizeMedium: 18,
  iconSizeNormal: 20,
  iconSizeLarge: 24,
  iconSizeXLarge: 28,
  iconSizeExtraLarge: 40,
  iconSizeSuperLarge: 60,
  iconBottomBar: 24,
  searchWindowHeight: 50,
  // About as tall as a feed card without a photo.
  sessionFeedSkeletonHeight: 144,
  extraSmallMobileResponsiveWidthBreakpoint: 320,
  extraSmallMobileResponsiveHeightBreakpoint: 667,
  mobileResponsiveWidthBreakpoint: 800,
  tabletResponsiveWidthBreakpoint: 1024,
  safeInsertPercentage: 0.7,
  sideBarWidth: 375,
  tooltipzIndex: 10050,
  gutterWidth: 12,
  optionRowHeight: 64,
  optionsListSectionHeaderHeight: getValueUsingPixelRatio(32, 38),
  overlayOpacity: 0.72,
  lineHeightXSmall: getValueUsingPixelRatio(11, 17),
  lineHeightSmall: getValueUsingPixelRatio(14, 16),
  lineHeightNormal: getValueUsingPixelRatio(16, 21),
  lineHeightLarge: getValueUsingPixelRatio(18, 24),
  lineHeightXLarge: getValueUsingPixelRatio(20, 24),
  lineHeightXXXLarge: getValueUsingPixelRatio(32, 37),
  lineHeightSizeh1: getValueUsingPixelRatio(28, 32),
  lineHeightSizeh2: getValueUsingPixelRatio(24, 28),
  lineHeightSignInHeroXSmall: getValueUsingPixelRatio(32, 37),
  // Of two lines and more: a card's headline in 17, the page over Home's text
  // in 17 and its headline in 36.
  lineHeightPlusAdTitle: getValueUsingPixelRatio(22, 25),
  lineHeightPlusAdText: getValueUsingPixelRatio(24, 27),
  lineHeightHero: 40,
  inputHeight: getValueUsingPixelRatio(52, 72),
  formErrorLineHeight: getValueUsingPixelRatio(18, 23),
  alternateTextHeight: getValueUsingPixelRatio(20, 24),
  INACTIVE_LABEL_TRANSLATE_Y: getValueUsingPixelRatio(16, 21),
  checkboxLabelActiveOpacity: 0.7,
  checkboxLabelHoverOpacity: 1,
  borderTopWidth: 1,
  onboardingModalWidth: 500,
  onboardingModalHeight: 732,
  signInContentMinHeight: 800,
  signInLogoHeightSmallScreen: 64,
  signInLogoSize: 75,
  signInLogoWidthLargeScreen: 144,
  signInLogoWidthPill: 132,
  signInLogoWidthLargeScreenPill: 162,
  sectionMargin: 16,
  hoverDimValue: 1,
  pressDimValue: 0.8,
  dimAnimationDuration: 50,

  textInputAutoGrowMaxHeight: 115,
  sessionUnitCountFontSize: 90,
  sessionSummaryUnitsFontSize: 44,
  sessionSummaryUnitsLineHeight: 48,
  joinedFeedUnitsFontSize: 24,
  joinedFeedUnitsLineHeight: 28,
  // These titles are 17 and grow with the phone's text size, so their lines do
  // too.
  notificationsEmptyTitleLineHeight: getValueUsingPixelRatio(22, 25),
  releaseNotesCardHeadlineLineHeight: getValueUsingPixelRatio(22, 25),
  // A figure inside a card of the Statistics screen.
  statsFigureFontSize: 24,
  statsFigureLineHeight: 28,
  // The labels around a chart, in `fontSizeSmall`.
  statsAxisLineHeight: getValueUsingPixelRatio(15, 23),
  // Two lines of text, which grow with the system's text size.
  statsPeriodRowHeight: getValueUsingPixelRatio(52, 64),
  // The session screen's tab bar: the space around its tabs and between them.
  sessionTabsPadding: 4,
  sessionTabsGap: 4,
  // One drink in a list of a session's drinks, and the strip that shows the last.
  sessionDrinkRowHeight: 52,
  // One row of the session screen's drink wheel.
  drinkWheelRowHeight: 58,
  addDrinkPanelBottomPadding,
  addDrinkPanelGap,
  addDrinkButtonHeight,
  servingStepperHeight,
  // How far the steppers slide up under the bar they are behind: as far as
  // their labels go. The bar stays a full touch target that ends above their
  // buttons, and its arrow is between the labels.
  servingDetailsBarOverlap: 24,
  // A screen narrower than this leaves a stepper's value less than 52 between
  // two full buttons, so they get narrower there.
  servingStepperFullWidthBreakpoint: 358,
  servingStepperButtonNarrowWidth: 36,
  // The number pad stands on all of that. How much of it fits a small screen
  // is worked out from its parts (`getServingPadLayout`).
  servingPadBottom:
    addDrinkPanelBottomPadding +
    addDrinkButtonHeight +
    addDrinkPanelGap +
    servingStepperHeight +
    addDrinkPanelGap,
  servingPadInFlowGap: 10,
  servingPadBorder: 1,
  servingPadPadding: 10,
  servingPadGap: 8,
  servingPadHeaderHeight: 40,
  servingPadChipHeight: 40,
  servingPadKeyGap: 6,
  servingPadKeyMinHeight: 40,
  drinkTypeIconSize: 34,
  // Small beer shares the beer icon; it is drawn smaller to tell them apart.
  drinkTypeIconSizeSmall: 27,
  // Holds the name and the serving under it at every text size.
  drinkCardRowHeight: Math.max(60, getValueUsingPixelRatio(60, 70)),
  drinkCardCheckIconSize: 13,
  drinkCardChevronSize: 10,
  // Holds the longest text of the two buttons under Home's first drinks.
  firstDrinkOtherStartMinWidth: getValueUsingPixelRatio(155, 212),
  // Two narrow buttons with a size like "1000 ml" between them.
  drinkCardStepperMinWidth: getValueUsingPixelRatio(152, 164),
  sessionDrinksTabHeight: 50,
  sessionDrinksInputWindowSize: 44,
  sessionColorMarkerSize: 20,
  numericSliderWidth: 280,
  numericSliderHeight: 40,
  successIndicatorSize: 20,
  successAnimationIconSize: 100,
  // The round button that floats over Home and the day screen.
  floatingActionButtonSize: 56,
  // A group's picture, whatever its size: people are round and groups are square,
  // so the two can't be mixed up. Emoji are drawn taller than their font size,
  // and Android clips them.
  groupTileRadiusRatio: 0.3,
  groupTileFontRatio: 0.5,
  groupTileLineHeightRatio: 0.625,
  // From a photo or a group's tile to the text, in a row of a list.
  groupRowGap: 14,
  groupIconEmojiSize: 26,
  groupIconEmojiLineHeight: 34,
  groupStripNameFontSize: getValueUsingPixelRatio(12, 18),
  groupCardRadius: 12,
  // One person's row in a group's month.
  groupMonthPhotoSize: 36,
  groupMonthRowGap: 12,
  groupUsualIconSize: 14,
  // As tall as what comes in their place on a group's page.
  groupSessionSkeletonHeight: 92,
  // The ring that keeps two overlapping photos apart.
  stackedAvatarBorderWidth: 2,
  qrCodeScreenSizePercentage: 0.7,
  qrCodeMinSizeLargeScreen: 300,

  // The cards in Home's row of friend suggestions. Two and a part of the third
  // fit any phone, which is what says that there are more.
  friendSuggestionsCardWidth: 152,
  friendSuggestionsCardGap: 8,
  friendSuggestionsPhotoSize: 64,

  // The morning recap's line of the evening. Its marks get smaller in a recap
  // up to these wide, and the space beside it changes with the smallest.
  recapMediumWidthBreakpoint: 380,
  recapSmallWidthBreakpoint: 340,
  recapLineMargin: 20,
  recapLineMarginSmall: 12,
  recapLineHeight: 64,
  // From the top of the line's box to the line itself.
  recapLineCenter: 20,
  recapCapWidth: 3,

  // The line of a timed night on its session page (docs/session-replay.md,
  // 8.3): the drinks' icons above it, the hours under it. From the line's ends
  // to its first and last hour, and from a mark's middle to its count.
  sessionNightLineHeight: 56,
  sessionNightLinePadding: 16,
  sessionNightMarkSize: 18,
  sessionNightMarkTop: 6,
  sessionNightLevelTop: 30,
  sessionNightLevelHeight: 4,
  sessionNightCountOffset: 6,
  sessionNightTileSize: 28,
  sessionNightTileRing: 2,
  sessionNightTileRadius: 7,
  sessionNightTilesHeight: 38,

  // The morning recap's walk. On a screen this low its parts move closer
  // together, and the chips give up height before anything else does.
  recapShortHeightBreakpoint: 660,
  // Lower than this, everything can't be on the screen at once, and it scrolls.
  recapMinHeight: 540,
  recapBodyMargin: 20,
  recapBodyMarginSmall: 16,
  recapHeaderBarHeight: 44,
  recapDiscSize: 56,
  recapDiscSizeShort: 48,
  recapGridHeight: 184,
  recapGridHeightShort: 152,
  recapGridMinHeight: 152,
  recapGridMinHeightShort: 120,
  recapGridMaxHeight: 240,
  recapGridGap: 8,
  recapRowHeight: 44,
  recapBadgeSize: 22,
  // The tokens share a row. Narrower than the least, the row scrolls.
  recapTokenGap: 6,
  recapTokenMinWidth: 48,
  recapTokenMaxWidth: 84,
  recapListFadeHeight: 30,
  // Three names stand side by side, so they grow less than other text does.
  recapChipNameFontSize: getValueUsingPixelRatio(13, 16),
  recapChipNameFontSizeSmall: getValueUsingPixelRatio(12, 13),
  recapChipNameLineHeight: getValueUsingPixelRatio(16, 20),

  // One-tap logging's drink buttons (docs/one-tap-logging.md). On a screen up to
  // these high they get smaller type, and at the lower one less space as well.
  drinkButtonShortHeightBreakpoint: 700,
  drinkButtonTinyHeightBreakpoint: 600,
  // Seven rows of 66 with 6 between them, and three lines of tiles without the
  // button under them.
  drinkButtonRowsMaxHeight: 498,
  drinkButtonTilesMaxHeight: 420,
  // The names and servings grow less than other text: they share one screen.
  drinkButtonNameFontSize: getValueUsingPixelRatio(17, 20),
  drinkButtonNameLineHeight: getValueUsingPixelRatio(22, 25),
  drinkButtonNameFontSizeShort: getValueUsingPixelRatio(16, 18),
  drinkButtonNameLineHeightShort: getValueUsingPixelRatio(20, 23),
  drinkButtonRowNameFontSizeTiny: getValueUsingPixelRatio(15, 16),
  drinkButtonRowNameLineHeightTiny: getValueUsingPixelRatio(20, 21),
  drinkButtonTileNameFontSizeTiny: getValueUsingPixelRatio(14, 16),
  drinkButtonTileNameLineHeightTiny: getValueUsingPixelRatio(18, 20),
  drinkButtonServingFontSize: getValueUsingPixelRatio(12, 14),
  drinkButtonServingLineHeight: getValueUsingPixelRatio(14, 17),
  drinkButtonServingFontSizeTiny: getValueUsingPixelRatio(11, 12),
  drinkButtonServingLineHeightTiny: getValueUsingPixelRatio(12, 14),
  drinkButtonsHintLineHeight: getValueUsingPixelRatio(16, 18),

  // The least a button gives a finger to hit, in both directions.
  touchTargetSize: 44,

  // Text that keeps its size whatever text size is set on the phone. Don't swap
  // these for `fontSize*` or `lineHeight*` entries with the same number: most
  // of those grow with the setting.
  headerEnvBadgeFontSize: 7,
  countBadgeFontSize: 11,
  recapHourFontSize: 11,
  sessionNightFontSize: 11,
  recapMarkSmallFontSize: 11,
  recapMarkFontSize: 12,
  recapBadgeFontSize: 13,
  recapTokenFontSize: 15,
  drinkButtonCountFontSize: 15,
  drinkButtonCountFontSizeLarge: 17,
  recapTotalFontSizeShort: 24,
  recapClockFontSizeSmall: 56,
  recapClockFontSize: 64,
  filterPillFontSize: 13,
  sectionTitleFontSize: 13,
  topTabBarLabelFontSize: 14,
  dateSelectorTitleFontSize: 17,
  signInProviderButtonFontSize: 17,
  drinkWheelRowNameFontSize: 21,
  servingPadKeyFontSize: 21,
  joinSessionCodeInputFontSize: 24,
  kpiValueFontSize: 24,
  sessionsCalendarDayLabelLineHeight: 10,
  bottomTabBarLabelLineHeight: 14,
  captureChipDetailLineHeight: 14,
  microCapsLabelLineHeight: 14,
  recapHourLineHeight: 14,
  sessionNightTextLineHeight: 14,
  recapMarkLineHeight: 14,
  recapBadgeLineHeight: 22,
  recapTokenLineHeight: 20,
  recapHeadingLineHeight: 24,
  recapQuestionLineHeight: 28,
  recapTotalLineHeightShort: 30,
  recapTitleLineHeight: 34,
  recapClockLineHeightSmall: 60,
  recapClockLineHeight: 68,
  captureChipTextLineHeight: 16,
  sectionTitleLineHeight: 16,
  sessionDrinkRowDetailLineHeight: 17,
  sharedDrinkNoteLineHeight: 18,
  drinkWheelRowNameLineHeight: 26,
  servingPadKeyLineHeight: 26,
  kpiValueLineHeight: 28,
  sessionJoinCodeLineHeight: 44,

  // The white margin around a QR code, which cameras need to find its edge.
  qrCodePanelPadding: 12,
  // Legible and above both stores' minimum badge size.
  storeBadgeHeight: 44,
  inviteCodeAvatarSize: 76,
  inviteCodeAvatarRing: 4,
} as const;
