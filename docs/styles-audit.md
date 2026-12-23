# Style audit

Measured on `15a69eed2` on 2026-12-23, before the refactor, by a script that lives in the pull request's history. Line numbers belong to that commit.

| What | Total | Used | Only by tests | Dead after another | Dead |
| --- | --- | --- | --- | --- | --- |
| keys of index.ts | 474 | 440 | 0 | 5 | 29 |
| helper classes | 148 | 139 | 0 | 0 | 9 |
| variables | 121 | 115 | 0 | 5 | 1 |
| theme keys | 63 | 61 | 0 | 0 | 2 |
| colors.ts entries | 64 | 63 | 0 | 0 | 1 |
| StyleUtils functions | 59 | 47 | 0 | 0 | 12 |
| font entries | 12 | 7 | 0 | 0 | 5 |
| other exports and types | 169 | 154 | 0 | 13 | 2 |

| Measure | Number |
| --- | --- |
| Lines under `src/styles` (code, commented-out code) | 7647 (5818, 38) in 80 files |
| Groups of equal keys in index.ts | 33 (39 keys too many) |
| Keys equal to one to three helper classes | 32 |
| Pairs that differ in one property | 83 |
| Groups of equal variables, colors.ts entries, theme keys | 16, 2, 12 |
| Keys of local `StyleSheet.create` (with an exact equivalent) | 111 in 36 files (34) |
| Inline style objects: static (with an exact equivalent), dynamic | 159 (56), 130 |
| Styles written out in more than one place in components | 33 |
| `useAnimatedStyle` calls, skipped | 22 |
| Raw colours to move: in `src/styles`, in components | 26, 15 |
| Direct imports of `@styles/theme/colors` outside `src/styles` | 6 |
| Raw font sizes and line heights: in `src/styles`, in components | 18, 13 |
| Of those: with an exact variable, only with a scaled one | 0, 20 |
| Raw spacing, sizes, radii: index.ts, StyleUtils, components | 566, 51, 285 |
| Raw spacing other than 0 (with a helper class for the same property and value) | 320 (179) |

## a. Size of the files under `src/styles`

| File | Lines | Code | Commented-out code | Keys or exports |
| --- | --- | --- | --- | --- |
| src/styles/index.ts | 3583 | 2853 | 31 (lines 19, 25, 26, 36, 37, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 130, 131, 132, 133, 134, 135, 152, 153, 154, 760, 918) | 474 |
| src/styles/utils/index.ts | 1340 | 949 | 3 (lines 836, 1030, 1031) | 57 |
| src/styles/utils/spacing.ts | 380 | 282 | 0 | 92 |
| src/styles/utils/generators/ModalStyleUtils.ts | 337 | 284 | 0 | 1 |
| src/styles/utils/generators/TooltipStyleUtils/index.ts | 310 | 200 | 0 | 1 |
| src/styles/theme/colors.ts | 169 | 120 | 4 (lines 13, 14, 15, 30) | 64 |
| src/styles/variables.ts | 145 | 132 | 0 | 121 |
| src/styles/theme/types.ts | 101 | 83 | 0 | 63 |
| src/styles/theme/themes/dark.ts | 97 | 83 | 0 | 63 |
| src/styles/theme/themes/light.ts | 97 | 83 | 0 | 63 |
| src/styles/utils/flex.ts | 95 | 69 | 0 | 22 |
| src/styles/utils/FontUtils/fontFamily/multiFontFamily/index.ts | 69 | 59 | 0 | 9 |
| src/styles/utils/types.ts | 67 | 61 | 0 | 12 |
| src/styles/utils/generators/TooltipStyleUtils/isOverlappingAtTop/index.ts | 62 | 30 | 0 | 1 |
| src/styles/utils/FontUtils/fontFamily/singleFontFamily/index.ts | 57 | 50 | 0 | 9 |
| src/styles/utils/generators/TooltipStyleUtils/computeHorizontalShift/index.ts | 50 | 26 | 0 | 2 |
| src/styles/utils/sizing.ts | 43 | 30 | 0 | 9 |
| src/styles/utils/FontUtils/index.ts | 29 | 15 | 0 | 2 |
| src/styles/utils/positioning.ts | 27 | 18 | 0 | 5 |
| src/styles/utils/cursor/index.ts | 26 | 20 | 0 | 5 |
| src/styles/utils/addOutlineWidth/index.ts | 25 | 16 | 0 | 1 |
| src/styles/utils/display.ts | 25 | 9 | 0 | 2 |
| src/styles/utils/hiddenKeepingGestures/index.ios.ts | 23 | 11 | 0 | 7 |
| src/styles/utils/FontUtils/fontFamily/types.ts | 22 | 18 | 0 | 1 |
| src/styles/utils/overflow.ts | 22 | 13 | 0 | 4 |
| src/styles/theme/context/ThemeStylesContext.ts | 20 | 15 | 0 | 2 |
| src/styles/utils/whiteSpace/index.ts | 15 | 13 | 0 | 3 |
| src/styles/theme/index.ts | 14 | 11 | 0 | 2 |
| src/styles/utils/borders.ts | 14 | 9 | 0 | 2 |
| src/styles/utils/cardStyles/index.ts | 14 | 8 | 0 | 1 |
| src/styles/utils/FontUtils/fontWeight/index.ts | 14 | 11 | 0 | 3 |
| src/styles/utils/cursor/types.ts | 12 | 9 | 0 | 1 |
| src/styles/utils/getNavigationModalCardStyles/index.website.ts | 12 | 8 | 0 | 1 |
| src/styles/utils/hiddenKeepingGestures/index.ts | 12 | 5 | 0 | 1 |
| src/styles/utils/overflowAuto/index.ts | 12 | 6 | 0 | 1 |
| src/styles/utils/writingDirection.ts | 12 | 6 | 0 | 1 |
| src/styles/utils/addOutlineWidth/types.ts | 11 | 9 | 0 | 1 |
| src/styles/utils/cursor/index.native.ts | 11 | 9 | 0 | 5 |
| src/styles/utils/generators/TooltipStyleUtils/isOverlappingAtTop/types.ts | 11 | 9 | 0 | 1 |
| src/styles/utils/addOutlineWidth/index.native.ts | 10 | 3 | 0 | 1 |
| src/styles/utils/generators/TooltipStyleUtils/computeHorizontalShift/types.ts | 10 | 8 | 0 | 1 |
| src/styles/utils/userSelect/index.ts | 10 | 8 | 0 | 1 |
| src/styles/utils/generators/types.ts | 9 | 7 | 0 | 1 |
| src/styles/utils/userSelect/index.native.ts | 9 | 7 | 0 | 1 |
| src/styles/utils/userSelect/types.ts | 9 | 8 | 0 | 1 |
| src/styles/utils/visibility/index.ts | 9 | 7 | 0 | 1 |
| src/styles/utils/whiteSpace/index.native.ts | 9 | 7 | 0 | 3 |
| src/styles/utils/wordBreak/index.ts | 9 | 7 | 0 | 1 |
| src/styles/utils/overflowAuto/index.native.ts | 8 | 5 | 0 | 1 |
| src/styles/utils/whiteSpace/types.ts | 8 | 6 | 0 | 1 |
| src/styles/theme/context/ThemeContext.ts | 7 | 5 | 0 | 1 |
| src/styles/utils/generators/TooltipStyleUtils/tooltipPlatformStyles/index.native.ts | 7 | 4 | 0 | 1 |
| src/styles/utils/generators/TooltipStyleUtils/tooltipPlatformStyles/index.ts | 7 | 4 | 0 | 1 |
| src/styles/utils/getNavigationModalCardStyles/index.ts | 7 | 5 | 0 | 1 |
| src/styles/utils/overscrollBehaviorContain/index.ts | 7 | 5 | 0 | 1 |
| src/styles/utils/pointerEventsAuto/index.ts | 7 | 5 | 0 | 1 |
| src/styles/utils/pointerEventsBoxNone/index.ts | 7 | 5 | 0 | 1 |
| src/styles/utils/pointerEventsNone/index.ts | 7 | 5 | 0 | 1 |
| src/styles/utils/visibility/index.native.ts | 7 | 5 | 0 | 1 |
| src/styles/utils/wordBreak/index.native.ts | 7 | 5 | 0 | 1 |
| src/styles/utils/cardStyles/index.native.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/cardStyles/types.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/FontUtils/fontFamily/multiFontFamily/index.native.ts | 5 | 2 | 0 | 9 |
| src/styles/utils/generators/TooltipStyleUtils/computeHorizontalShift/index.native.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/generators/TooltipStyleUtils/isOverlappingAtTop/index.native.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/getNavigationModalCardStyles/types.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/hiddenKeepingGestures/types.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/overflowAuto/types.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/overscrollBehaviorContain/index.native.ts | 5 | 3 | 0 | 0 |
| src/styles/utils/overscrollBehaviorContain/types.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/pointerEventsAuto/index.native.ts | 5 | 3 | 0 | 0 |
| src/styles/utils/pointerEventsAuto/types.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/pointerEventsBoxNone/index.native.ts | 5 | 3 | 0 | 0 |
| src/styles/utils/pointerEventsBoxNone/types.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/pointerEventsNone/types.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/visibility/types.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/wordBreak/types.ts | 5 | 3 | 0 | 1 |
| src/styles/utils/FontUtils/fontFamily/index.native.ts | 3 | 2 | 0 | 1 |
| src/styles/utils/FontUtils/fontFamily/index.ts | 3 | 2 | 0 | 1 |
| src/styles/utils/titleBarHeight/index.ts | 1 | 1 | 0 | 1 |
| Total | 7647 | 5818 | 38 | 1163 |

## b. Unused

| What | Total | Used | Only by tests | Dead after another | Dead |
| --- | --- | --- | --- | --- | --- |
| keys of index.ts | 474 | 440 | 0 | 5 | 29 |
| helper classes | 148 | 139 | 0 | 0 | 9 |
| variables | 121 | 115 | 0 | 5 | 1 |
| theme keys | 63 | 61 | 0 | 0 | 2 |
| colors.ts entries | 64 | 63 | 0 | 0 | 1 |
| StyleUtils functions | 59 | 47 | 0 | 0 | 12 |
| font entries | 12 | 7 | 0 | 0 | 5 |
| other exports and types | 169 | 154 | 0 | 13 | 2 |

| Kind | Name | Place | Why | Still named by | Read by a script |
| --- | --- | --- | --- | --- | --- |
| color | `brandIconBg` | src/styles/theme/colors.ts:24 | nothing uses it |  | scripts/generate-icons.mjs, scripts/sync-brand-colors.mjs |
| declaration | `avatarFontSizes` | src/styles/utils/index.ts:77 | only dead code uses it | declaration:utils#getAvatarExtraFontSizeStyle |  |
| declaration | `avatarBorderWidths` | src/styles/utils/index.ts:89 | only dead code uses it | declaration:utils#getAvatarBorderWidth |  |
| declaration | `getAvatarExtraFontSizeStyle` | src/styles/utils/index.ts:223 | only dead code uses it | styleUtil:getAvatarExtraFontSizeStyle |  |
| declaration | `getAvatarBorderWidth` | src/styles/utils/index.ts:232 | only dead code uses it | styleUtil:getAvatarBorderWidth |  |
| declaration | `getBackgroundAndBorderStyle` | src/styles/utils/index.ts:304 | only dead code uses it | styleUtil:getBackgroundAndBorderStyle |  |
| declaration | `getTextColorStyle` | src/styles/utils/index.ts:325 | only dead code uses it | styleUtil:getTextColorStyle |  |
| declaration | `getPaddingLeft` | src/styles/utils/index.ts:624 | only dead code uses it | styleUtil:getPaddingLeft |  |
| declaration | `getPaddingRight` | src/styles/utils/index.ts:633 | only dead code uses it | styleUtil:getPaddingRight |  |
| declaration | `AvatarBorderStyleParams` | src/styles/utils/index.ts:674 | only dead code uses it | declaration:utils#getHorizontalStackedAvatarBorderStyle (type) |  |
| declaration | `getHorizontalStackedAvatarBorderStyle` | src/styles/utils/index.ts:682 | only dead code uses it | styleUtil:getHorizontalStackedAvatarBorderStyle |  |
| declaration | `getHorizontalStackedAvatarStyle` | src/styles/utils/index.ts:707 | only dead code uses it | styleUtil:getHorizontalStackedAvatarStyle |  |
| declaration | `getHorizontalStackedOverlayAvatarStyle` | src/styles/utils/index.ts:720 | only dead code uses it | styleUtil:getHorizontalStackedOverlayAvatarStyle |  |
| declaration | `AvatarSize` | src/styles/utils/types.ts:47 | only dead code uses it | declaration:utils#getHorizontalStackedOverlayAvatarStyle (type) |  |
| declaration | `WorkspaceColorStyle` | src/styles/utils/types.ts:50 | nothing uses it |  |  |
| declaration | `EreceiptColorStyle` | src/styles/utils/types.ts:51 | nothing uses it |  |  |
| font | `SYSTEM` | src/styles/utils/FontUtils/fontFamily/multiFontFamily/index.ts:11 | nothing uses it |  |  |
| font | `MONOSPACE_BOLD` | src/styles/utils/FontUtils/fontFamily/multiFontFamily/index.ts:22 | nothing uses it |  |  |
| font | `EXP_NEUE_ITALIC` | src/styles/utils/FontUtils/fontFamily/multiFontFamily/index.ts:38 | nothing uses it |  |  |
| font | `EXP_NEUE_BOLD_ITALIC` | src/styles/utils/FontUtils/fontFamily/multiFontFamily/index.ts:43 | nothing uses it |  |  |
| font | `EXP_NEW_KANSAS_MEDIUM_ITALIC` | src/styles/utils/FontUtils/fontFamily/multiFontFamily/index.ts:54 | nothing uses it |  |  |
| helper | `br2` | src/styles/utils/borders.ts:7 | nothing uses it |  |  |
| helper | `dInline` | src/styles/utils/display.ts:21 | nothing uses it |  |  |
| helper | `mnw2` | src/styles/utils/sizing.ts:17 | nothing uses it |  |  |
| helper | `wAuto` | src/styles/utils/sizing.ts:40 | nothing uses it |  |  |
| helper | `mr5` | src/styles/utils/spacing.ts:78 | nothing uses it |  |  |
| helper | `ml0` | src/styles/utils/spacing.ts:82 | nothing uses it |  |  |
| helper | `mtAuto` | src/styles/utils/spacing.ts:134 | nothing uses it |  |  |
| helper | `pr1` | src/styles/utils/spacing.ts:257 | nothing uses it |  |  |
| helper | `pl1` | src/styles/utils/spacing.ts:281 | nothing uses it |  |  |
| style | `displayNameTooltipEllipsis` | src/styles/index.ts:653 | nothing uses it |  |  |
| style | `avatarInnerText` | src/styles/index.ts:671 | nothing uses it |  |  |
| style | `avatarInnerTextSmall` | src/styles/index.ts:679 | nothing uses it |  |  |
| style | `avatar` | src/styles/index.ts:687 | only dead code uses it | styleUtil:getContainerStyles |  |
| style | `avatarMargin` | src/styles/index.ts:729 | only dead code uses it | styleUtil:getContainerStyles |  |
| style | `avatarMarginChat` | src/styles/index.ts:733 | only dead code uses it | styleUtil:getContainerStyles |  |
| style | `avatarMarginSmall` | src/styles/index.ts:737 | only dead code uses it | styleUtil:getContainerStyles |  |
| style | `avatarMarginSmaller` | src/styles/index.ts:741 | only dead code uses it | styleUtil:getContainerStyles |  |
| style | `highlightBG` | src/styles/index.ts:876 | nothing uses it |  |  |
| style | `headerBarDesktopHeight` | src/styles/index.ts:945 | nothing uses it |  |  |
| style | `headerProgressBarContainer` | src/styles/index.ts:967 | nothing uses it |  |  |
| style | `headerProgressBar` | src/styles/index.ts:973 | nothing uses it |  |  |
| style | `headerProgressBarFill` | src/styles/index.ts:981 | nothing uses it |  |  |
| style | `noRightBorderRadius` | src/styles/index.ts:1071 | nothing uses it |  |  |
| style | `noLeftBorderRadius` | src/styles/index.ts:1076 | nothing uses it |  |  |
| style | `peopleRow` | src/styles/index.ts:2290 | nothing uses it |  |  |
| style | `singleAvatar` | src/styles/index.ts:2627 | nothing uses it |  |  |
| style | `singleAvatarSmall` | src/styles/index.ts:2634 | nothing uses it |  |  |
| style | `singleAvatarMedium` | src/styles/index.ts:2641 | nothing uses it |  |  |
| style | `secondAvatar` | src/styles/index.ts:2670 | nothing uses it |  |  |
| style | `secondAvatarSmall` | src/styles/index.ts:2679 | nothing uses it |  |  |
| style | `secondAvatarMedium` | src/styles/index.ts:2688 | nothing uses it |  |  |
| style | `secondAvatarSubscript` | src/styles/index.ts:2697 | nothing uses it |  |  |
| style | `secondAvatarSubscriptCompact` | src/styles/index.ts:2703 | nothing uses it |  |  |
| style | `secondAvatarSubscriptSmallNormal` | src/styles/index.ts:2709 | nothing uses it |  |  |
| style | `selectionListStickyHeader` | src/styles/index.ts:2727 | nothing uses it |  |  |
| style | `optionsListSectionHeader` | src/styles/index.ts:2836 | nothing uses it |  |  |
| style | `shortTermsHorizontalRule` | src/styles/index.ts:2864 | nothing uses it |  |  |
| style | `subscriptIcon` | src/styles/index.ts:2914 | nothing uses it |  |  |
| style | `lh16` | src/styles/index.ts:2985 | nothing uses it |  |  |
| style | `textInputPrefixWrapper` | src/styles/index.ts:3078 | nothing uses it |  |  |
| style | `textInputSuffixWrapper` | src/styles/index.ts:3090 | nothing uses it |  |  |
| style | `textInputPrefix` | src/styles/index.ts:3102 | nothing uses it |  |  |
| style | `textInputSuffix` | src/styles/index.ts:3109 | nothing uses it |  |  |
| styleUtil | `getAvatarBorderRadius` | src/styles/utils/index.ts:801 | nothing uses it |  |  |
| styleUtil | `getAvatarBorderWidth` | src/styles/utils/index.ts:803 | nothing uses it |  |  |
| styleUtil | `getAvatarExtraFontSizeStyle` | src/styles/utils/index.ts:804 | nothing uses it |  |  |
| styleUtil | `getBackgroundAndBorderStyle` | src/styles/utils/index.ts:807 | nothing uses it |  |  |
| styleUtil | `getPaddingLeft` | src/styles/utils/index.ts:811 | nothing uses it |  |  |
| styleUtil | `getPaddingRight` | src/styles/utils/index.ts:812 | nothing uses it |  |  |
| styleUtil | `getHorizontalStackedAvatarBorderStyle` | src/styles/utils/index.ts:816 | nothing uses it |  |  |
| styleUtil | `getHorizontalStackedAvatarStyle` | src/styles/utils/index.ts:817 | nothing uses it |  |  |
| styleUtil | `getHorizontalStackedOverlayAvatarStyle` | src/styles/utils/index.ts:818 | nothing uses it |  |  |
| styleUtil | `getTextColorStyle` | src/styles/utils/index.ts:831 | nothing uses it |  |  |
| styleUtil | `getContainerStyles` | src/styles/utils/index.ts:1249 | nothing uses it |  |  |
| styleUtil | `getCharacterPadding` | src/styles/utils/index.ts:1320 | nothing uses it |  |  |
| themeKey | `activeComponentBG` | src/styles/theme/types.ts:56 | nothing uses it |  |  |
| themeKey | `sidebar` | src/styles/theme/types.ts:57 | nothing uses it |  |  |
| variable | `contentHeaderDesktopHeight` | src/styles/variables.ts:22 | only dead code uses it | style:headerBarDesktopHeight |  |
| variable | `componentSizeMedium` | src/styles/variables.ts:29 | only dead code uses it | style:headerProgressBar |  |
| variable | `fontSizeMedium` | src/styles/variables.ts:61 | only dead code uses it | declaration:utils#avatarFontSizes |  |
| variable | `iconSizeXXXSmall` | src/styles/variables.ts:71 | only dead code uses it | style:headerProgressBar |  |
| variable | `iconHeader` | src/styles/variables.ts:81 | nothing uses it |  |  |
| variable | `avatarChatSpacing` | src/styles/variables.ts:110 | only dead code uses it | style:avatarMargin, style:avatarMarginChat, style:avatarMarginSmall, style:avatarMarginSmaller |  |

### Whole style files that nothing imports, or that hold only dead code

None.

### Style keys read only by files the app never loads

None.

Files no import leads to from the entry points: src/components/Charts/WeeklyBars/WeeklyBars.tsx, src/components/FeatureGate.tsx, src/libs/BootSplash/types.ts, src/libs/shims/LinearGradientWeb.tsx, src/libs/shims/ReactNativeConfigWeb.js, src/types/utils/asMutable.ts, src/utils/SafeString.ts.

### Uses the check can only read in part

A computed key, or an object that is passed on without its type. When one of these can reach a key, the key counts as used.

| Place | Object | Text | Why |
| --- | --- | --- | --- |
| src/styles/utils/FontUtils/fontFamily/multiFontFamily/index.ts:62 | fontFamily | `Object.keys(fontFamily)` | passed as {} |
| src/styles/utils/FontUtils/fontFamily/multiFontFamily/index.ts:63 | fontFamily | `fontFamily[key as keyof FontFamilyStyles]` | computed key of any name |
| src/components/Text.tsx:48 | fontFamily | `FontUtils.fontFamily.platform[family]` | computed key of any name |
| `__tests__/unit/SessionNumberBlock.test.tsx:83` | theme | `createStyles(theme)` | passed as any |
| `__tests__/unit/SessionNumberBlock.test.tsx:84` | theme | `mockUseTheme.mockReturnValue(theme)` | passed as any |
| `__tests__/unit/SessionNumberBlock.test.tsx:86` | theme | `createStyleUtils(theme, styles)` | passed as any |
| `__tests__/unit/SessionSummaryRow.test.tsx:83` | theme | `mockUseTheme.mockReturnValue(theme)` | passed as any |
| `__tests__/unit/SessionSummaryRow.test.tsx:84` | theme | `createStyles(theme)` | passed as any |

Accesses without a type that carry the name of something listed above: none.

## c. Exact duplicates

Equal on web, iOS and Android, in both themes and at every font scale. Equal in value only: whether two keys mean the same thing is a decision.

### Keys of index.ts with the same value

| Keys | Value in the dark theme on web |
| --- | --- |
| `paletteWeekPreviewSurface` (177), `appBG` (880), `selectionListStickyHeader` (2727) | `{"backgroundColor":"#0D1117"}` |
| `generalSectionTitle` (206), `accountSettingsSectionTitle` (228), `textStrong` (3029) | `{"fontFamily":"Expensify Neue, Segoe UI Emoji, Noto Color Emoji","fontStyle":"normal","fontWeight":"700"}` |
| `badgeSuccess` (263), `captureChipSelected` (1885), `tipJarTierDiscSelected` (3509) | `{"backgroundColor":"#F5C400"}` |
| `borderRadiusNormal` (320), `buttonContainer` (405) | `{"borderRadius":100}` |
| `buttonOpacityDisabled` (479), `opacitySemiTransparent` (2250) | `{"opacity":0.5}` |
| `buttonSuccessText` (493), `captureChipTextSelected` (1897), `textBlack` (3248) | `{"color":"#0D1117"}` |
| `buttonDangerText` (511), `textWhite` (3244) | `{"color":"#F0F6FC"}` |
| `colorMuted` (590), `textSupporting` (3037) | `{"color":"#E1E7ED"}` |
| `createMenuHeaderText` (609), `textLabelSupporting` (3232) | `{"color":"#E1E7ED","fontFamily":"Expensify Neue, Segoe UI Emoji, Noto Color Emoji","fontSize":13,"fontStyle":"normal","fontWeight":"400"}` |
| `avatar` (687), `avatarNormal` (705) | `{"borderRadius":20,"height":40,"width":40}` |
| `avatarMarginSmall` (737), `avatarMarginSmaller` (741) | `{"marginRight":8}` |
| `headerText` (993), `sessionPeopleCount` (1628) | `{"color":"#F0F6FC","fontFamily":"Expensify Neue, Segoe UI Emoji, Noto Color Emoji","fontSize":15,"fontStyle":"normal","fontWeight":"700"}` |
| `noRightBorderRadius` (1071), `secureInput` (3073) | `{"borderBottomRightRadius":0,"borderTopRightRadius":0}` |
| `sessionNumberRow` (1157), `periodHeader` (2408) | `{"alignItems":"center","flexDirection":"row","minHeight":48}` |
| `sessionNumberDrink` (1178), `sessionFeedPrivate` (1283) | `{"alignItems":"center","flexDirection":"row","gap":3}` |
| `sessionFeedNameRow` (1277), `signInProviderButtonContent` (2795) | `{"alignItems":"center","flexDirection":"row","gap":8}` |
| `sessionFeedNewButtonFaceBehind` (1382), `sessionPeopleAvatarOverlap` (1615) | `{"marginLeft":-8}` |
| `sessionVisibilityChoiceRing` (1432), `supporterPlanRadioOuter` (3363) | `{"alignItems":"center","borderColor":"#3D444D","borderRadius":10,"borderWidth":2,"height":20,"justifyContent":"center","width":20}` |
| `sessionVisibilityChoiceDot` (1447), `supporterPlanRadioInner` (3377) | `{"backgroundColor":"#F5C400","borderRadius":5,"height":10,"width":10}` |
| `sessionTabTextActive` (1674), `textPlainColor` (3008), `tipJarTierNameSelected` (3522) | `{"color":"#F0F6FC"}` |
| `servingSteppers` (1778), `tipJarTierRow` (3478) | `{"flexDirection":"row","gap":10}` |
| `servingStepperLabel` (1795), `sessionDrinkStripLabel` (1932) | `{"color":"#E1E7ED","fontFamily":"Expensify Neue, Segoe UI Emoji, Noto Color Emoji","fontSize":11,"fontStyle":"normal","fontWeight":"700","letterSpacing":0.8,"lineHeight":14,"textTransform":"uppercase"}` |
| `sessionDrinkRowName` (2002), `tipJarReceiptTitle` (3464) | `{"color":"#F0F6FC","fontFamily":"Expensify Neue, Segoe UI Emoji, Noto Color Emoji","fontSize":15,"fontStyle":"normal","fontWeight":"700","lineHeight":20}` |
| `popoverMenuText` (2319), `textNormalThemeText` (3016) | `{"color":"#F0F6FC","fontSize":15}` |
| `onboardingNavigatorOuterView` (2352), `sessionsCalendarWeekCell` (2500) | `{"alignItems":"center","flex":1,"justifyContent":"center"}` |
| `periodHeaderLabelText` (2422), `textLoading` (3238) | `{"color":"#F0F6FC","fontFamily":"Expensify Neue, Segoe UI Emoji, Noto Color Emoji","fontSize":17,"fontStyle":"normal","fontWeight":"700"}` |
| `periodHeaderNavButtonGap` (2465), `sessionsCalendarCompactSkeletonNavButton` (2545) | `{"marginLeft":6}` |
| `sidebarLinkText` (2877), `sidebarLinkActiveText` (2894) | `{"color":"#E1E7ED","fontSize":15,"overflow":"hidden","textDecorationLine":"none"}` |
| `textSuccess` (3025), `textAppColor` (3056) | `{"color":"#F5C400"}` |
| `textInputPrefix` (3102), `textInputSuffix` (3109) | `{"color":"#F0F6FC","fontFamily":"Expensify Neue, Segoe UI Emoji, Noto Color Emoji","fontSize":15,"fontStyle":"normal","fontWeight":"400","verticalAlign":"middle"}` |
| `supporterPlanCardSelected` (3359), `supporterPlanRadioOuterSelected` (3373), `tipJarTierCardSelected` (3496) | `{"borderColor":"#F5C400"}` |
| `supporterCtaText` (3412), `tipJarCtaText` (3553) | `{"color":"#1F2329"}` |
| `tipJarReceiptNote` (3471), `tipJarFinePrint` (3557) | `{"color":"#E1E7ED","fontFamily":"Expensify Neue, Segoe UI Emoji, Noto Color Emoji","fontSize":13,"fontStyle":"normal","fontWeight":"400","lineHeight":18}` |

Keys that look the same only at font scale 1: `sessionVisibilityChoiceTitle`, `sessionDrinkRowName`, `tipJarReceiptTitle`.

### Keys that equal one to three helper classes

| Key | Place | Helper classes |
| --- | --- | --- |
| `colorPaletteEditButton` | src/styles/index.ts:163 | `ph4` |
| `bottomTabButton` | src/styles/index.ts:371 | `justifyContentCenter` + `alignItemsCenter` + `w100` |
| `modalAnimatedContainer` | src/styles/index.ts:636 | `w100` |
| `dotIndicatorMessage` | src/styles/index.ts:660 | `dFlex` + `flexRow` + `alignItemsCenter` |
| `avatarMargin` | src/styles/index.ts:729 | `mr3` |
| `avatarMarginChat` | src/styles/index.ts:733 | `mr0` |
| `avatarMarginSmall` | src/styles/index.ts:737 | `mr2` |
| `avatarMarginSmaller` | src/styles/index.ts:741 | `mr2` |
| `menuItemRowFlex` | src/styles/index.ts:1034 | `flexRow` + `justifyContentBetween` + `alignItemsCenter` |
| `sessionNumberLabels` | src/styles/index.ts:1163 | `flexShrink0` + `ml2` |
| `sessionNumberPieceClip` | src/styles/index.ts:1208 | `flex1` + `overflowHidden` |
| `sessionFeedNameRow` | src/styles/index.ts:1277 | `flexRow` + `alignItemsCenter` + `gap2` |
| `sessionFeedPhotoScale` | src/styles/index.ts:1342 | `mt1Half` |
| `sessionMenuHeader` | src/styles/index.ts:1408 | `ph5` + `pb3` |
| `sessionVisibilityChoices` | src/styles/index.ts:1415 | `gap2` |
| `feedIntroBody` | src/styles/index.ts:1493 | `ph5` + `pt5` + `pb2` |
| `feedIntroFooter` | src/styles/index.ts:1505 | `ph5` + `pt4` + `gap3` |
| `sessionPeopleAvatars` | src/styles/index.ts:1602 | `flexRow` + `alignItemsCenter` |
| `swipeRow` | src/styles/index.ts:2019 | `overflowHidden` |
| `pageWrapper` | src/styles/index.ts:2284 | `alignItemsCenter` + `w100` + `p5` |
| `onboardingNavigatorOuterView` | src/styles/index.ts:2352 | `flex1` + `justifyContentCenter` + `alignItemsCenter` |
| `sectionMenuItemTopDescription` | src/styles/index.ts:2367 | `wAuto` + `mhn8` + `ph8` |
| `sessionsCalendarHeader` | src/styles/index.ts:2417 | `flex1` + `ph1` |
| `periodHeaderCaret` | src/styles/index.ts:2438 | `ml1` |
| `sessionsCalendarWeekCell` | src/styles/index.ts:2500 | `flex1` + `justifyContentCenter` + `alignItemsCenter` |
| `sessionsCalendarWeekCellBlank` | src/styles/index.ts:2506 | `flex1` |
| `sessionsCalendarDayNameCell` | src/styles/index.ts:2518 | `flex1` + `alignItemsCenter` |
| `signInProviderButtonContent` | src/styles/index.ts:2795 | `flexRow` + `alignItemsCenter` + `gap2` |
| `optionsListSectionHeader` | src/styles/index.ts:2836 | `mt2` + `mb1` |
| `textInputLeftIconContainer` | src/styles/index.ts:3068 | `justifyContentCenter` + `pr2` |
| `supporterBadgePill` | src/styles/index.ts:3387 | `ml0` |
| `offlineIndicatorContainer` | src/styles/index.ts:3564 | `pv2` + `ph5` |

Helper classes with the same value: none.

Helper classes replaced by a key of the same name: none.

### variables.ts: the same value at every scale, and the same kind by name

| Names | Value | Kind |
| --- | --- | --- |
| `sessionsCalendarDaySize`, `sessionDrinksInputWindowSize` | `44` | component size |
| `componentSizeNormal`, `numericSliderHeight` | `40` | component size |
| `componentSizeLarge`, `sessionDrinkRowHeight` | `52` | component size |
| `componentBorderRadius`, `componentBorderRadiusNormal`, `borderRadiusSmall` | `8` | radius |
| `componentBorderRadiusXLarge`, `componentBorderRadiusRounded` | `24` | radius |
| `appModalAppIconSize`, `iconHeader` | `48` | icon size |
| `avatarSizeHeader`, `avatarSizeNormal` | `40` | avatar size |
| `avatarSizeMidSubscript`, `avatarSizeMentionIcon` | `16` | avatar size |
| `iconSizeLarge`, `iconBottomBar` | `24` | icon size |
| `searchWindowHeight`, `sessionDrinksTabHeight` | `50` | component size |
| `safeInsertPercentage`, `qrCodeScreenSizePercentage` | `0.7` | share |
| `gutterWidth`, `avatarChatSpacing` | `12` | spacing |
| `optionRowHeight`, `signInLogoHeightSmallScreen` | `64` | component size |
| `lineHeightXXXLarge`, `lineHeightSignInHeroXSmall` | `32 \| 37` | line height |
| `checkboxLabelHoverOpacity`, `hoverDimValue` | `1` | opacity |
| `sessionColorMarkerSize`, `successIndicatorSize` | `20` | component size |

### theme/colors.ts

| Names | Value | Kind |
| --- | --- | --- |
| `white`, `brandIconBg`, `productLight100` | `"#FFFFFF"` |  |
| `productLight200`, `productLight300` | `"#F6F8FA"` |  |

### Theme keys with the same value in both themes

| Names | Value | Kind |
| --- | --- | --- |
| `appBG`, `componentBG`, `sidebar` | `"#0D1117" \| "#FFFFFF"` |  |
| `splashBG`, `appColor`, `iconMenu`, `iconSuccessFill`, `success` | `"#F5C400"` |  |
| `highlightBG`, `cardBG` | `"#151B23" \| "#F6F8FA"` |  |
| `darkBG`, `textOnBrand` | `"#1F2329"` |  |
| `border`, `borderLighter`, `buttonDefaultBG`, `overlay`, `activeComponentBG` | `"#3D444D" \| "#D0D9E0"` |  |
| `icon`, `textMutedReversed`, `offline`, `placeholderText` | `"#9198A1" \| "#59636E"` |  |
| `iconHovered`, `text`, `inverse`, `heading` | `"#F0F6FC" \| "#1F2329"` |  |
| `textSupporting`, `spinner` | `"#E1E7ED" \| "#2F3339"` |  |
| `danger`, `textError` | `"#FF4949"` |  |
| `dangerHover`, `dangerPressed` | `"#DB2A2A"` |  |
| `addHover`, `checkBox` | `"#FFCC80"` |  |
| `searchBarBG`, `hoverComponentBG` | `"#212830" \| "#F6F8FA"` |  |

### Keys that set a property to `undefined`

With `StyleSheet.create` these also clear an earlier style on web.

| Key | Place | Properties |
| --- | --- | --- |
| `buttonText` | src/styles/index.ts:409 | lineHeight |
| `avatarInnerText` | src/styles/index.ts:671 | lineHeight |
| `avatarInnerTextSmall` | src/styles/index.ts:679 | lineHeight |
| `headerEnvBadgeText` | src/styles/index.ts:961 | lineHeight |

## d. Keys that differ in one property

Pairs of static keys of index.ts that share at least two other properties.

| Keys | Property | First | Second | Shared properties |
| --- | --- | --- | --- | --- |
| `generalSectionTitle`, `plainSectionTitle` | fontWeight | `"700"` | `"400"` | 2 |
| `generalSectionTitle`, `sidebarLinkTextBold` | color | `<missing>` | `"#F0F6FC" \| "#1F2329"` | 3 |
| `plainSectionTitle`, `accountSettingsSectionTitle` | fontWeight | `"400"` | `"700"` | 2 |
| `plainSectionTitle`, `textStrong` | fontWeight | `"400"` | `"700"` | 2 |
| `accountSettingsSectionTitle`, `sidebarLinkTextBold` | color | `<missing>` | `"#F0F6FC" \| "#1F2329"` | 3 |
| `borderTop`, `sessionsCalendarContainer` | borderBottomWidth | `<missing>` | `1` | 2 |
| `borderBottom`, `sessionsCalendarContainer` | borderTopWidth | `<missing>` | `1` | 2 |
| `borderBottom`, `shortTermsHorizontalRule` | marginHorizontal | `<missing>` | `12` | 2 |
| `bottomTabButton`, `popoverMenuIcon` | width | `"100%"` | `40` | 2 |
| `buttonLarge`, `buttonLargeSuccess` | backgroundColor | `"#3D444D" \| "#D0D9E0"` | `"#F5C400"` | 4 |
| `buttonSmallText`, `buttonMediumText` | fontSize | `11 \| 14.850000000000001 \| 17` | `13 \| 17.55 \| 19` | 4 |
| `buttonSmallText`, `buttonLargeText` | fontSize | `11 \| 14.850000000000001 \| 17` | `15 \| 20.25 \| 21` | 4 |
| `buttonMediumText`, `buttonLargeText` | fontSize | `13 \| 17.55 \| 19` | `15 \| 20.25 \| 21` | 4 |
| `createMenuHeaderText`, `textLabelError` | color | `"#E1E7ED" \| "#2F3339"` | `"#FF4949"` | 4 |
| `createMenuHeaderText`, `furtherDetailsText` | fontSize | `13 \| 17.55 \| 19` | `11 \| 14.850000000000001 \| 17` | 4 |
| `createMenuHeaderText`, `tipJarReceiptNote` | lineHeight | `<missing>` | `18 \| 24` | 5 |
| `createMenuHeaderText`, `tipJarFinePrint` | lineHeight | `<missing>` | `18 \| 24` | 5 |
| `modalBackdrop`, `swipeRowFlash` | backgroundColor | `"black"` | `"#F5C400"` | 5 |
| `displayNameTooltipEllipsis`, `secondAvatarSubscriptSmallNormal` | opacity | `0` | `<missing>` | 3 |
| `dotIndicatorMessage`, `sessionPeopleAvatars` | display | `"flex"` | `<missing>` | 2 |
| `avatarSmaller`, `singleAvatar` | backgroundColor | `<missing>` | `"#9198A1" \| "#59636E"` | 3 |
| `floatingActionButtonGlassOverlay`, `floatingActionButtonGlassTint` | backgroundColor | `"#3D444D" \| "#D0D9E0"` | `"#F5C400"` | 2 |
| `floatingActionButtonGlassOverlay`, `floatingActionButtonPressed` | backgroundColor | `"#3D444D" \| "#D0D9E0"` | `"#FFC457"` | 2 |
| `floatingActionButtonGlassTint`, `floatingActionButtonPressed` | backgroundColor | `"#F5C400"` | `"#FFC457"` | 2 |
| `formHelp`, `mutedTextLabel` | marginBottom | `4` | `<missing>` | 3 |
| `fullScreenCenteredContent`, `onboardingNavigatorOuterView` | overflow | `"hidden"` | `<missing>` | 3 |
| `fullScreenCenteredContent`, `sessionsCalendarWeekCell` | overflow | `"hidden"` | `<missing>` | 3 |
| `headerText`, `sessionVisibilityChoiceTitle` | lineHeight | `<missing>` | `20 \| 24` | 5 |
| `headerText`, `sessionTabText` | color | `"#F0F6FC" \| "#1F2329"` | `"#E1E7ED" \| "#2F3339"` | 4 |
| `headerText`, `sessionDrinkRowName` | lineHeight | `<missing>` | `20 \| 27 \| 28` | 5 |
| `headerText`, `periodHeaderLabelText` | fontSize | `15 \| 20.25 \| 21` | `17 \| 19` | 4 |
| `headerText`, `sidebarLinkTextBold` | fontSize | `15 \| 20.25 \| 21` | `<missing>` | 4 |
| `headerText`, `textLoading` | fontSize | `15 \| 20.25 \| 21` | `17 \| 19` | 4 |
| `headerText`, `tipJarReceiptTitle` | lineHeight | `<missing>` | `20 \| 27 \| 28` | 5 |
| `menuItemRowFlex`, `sessionPeopleAvatars` | justifyContent | `"space-between"` | `<missing>` | 2 |
| `menuItemRowFlex`, `servingStepperRow` | width | `<missing>` | `"100%"` | 3 |
| `sessionSummaryTallyText`, `sessionDrinkStripDoorText` | color | `"#E1E7ED" \| "#2F3339"` | `"#F0F6FC" \| "#1F2329"` | 5 |
| `sessionNumberRow`, `sessionPeopleAvatars` | minHeight | `48` | `<missing>` | 2 |
| `sessionNumberDrink`, `sessionFeedNameRow` | gap | `3` | `8` | 2 |
| `sessionNumberDrink`, `sessionPeopleAvatars` | gap | `3` | `<missing>` | 2 |
| `sessionNumberDrink`, `signInProviderButtonContent` | gap | `3` | `8` | 2 |
| `sessionFeedNameRow`, `sessionFeedPrivate` | gap | `8` | `3` | 2 |
| `sessionFeedNameRow`, `sessionPeopleAvatars` | gap | `8` | `<missing>` | 2 |
| `sessionFeedPrivate`, `sessionPeopleAvatars` | gap | `3` | `<missing>` | 2 |
| `sessionFeedPrivate`, `signInProviderButtonContent` | gap | `3` | `8` | 2 |
| `sessionVisibilityChoiceTitle`, `sessionPeopleCount` | lineHeight | `20 \| 24` | `<missing>` | 5 |
| `sessionVisibilityChoiceTitle`, `sessionDrinkRowName` | lineHeight | `20 \| 24` | `20 \| 27 \| 28` | 5 |
| `sessionVisibilityChoiceTitle`, `tipJarReceiptTitle` | lineHeight | `20 \| 24` | `20 \| 27 \| 28` | 5 |
| `sessionHeaderTitle`, `captureChipWrapper` | marginRight | `12` | `<missing>` | 2 |
| `sessionPeopleAvatars`, `periodHeader` | minHeight | `<missing>` | `48` | 2 |
| `sessionPeopleAvatars`, `signInProviderButtonContent` | gap | `<missing>` | `8` | 2 |
| `sessionPeopleCount`, `sessionTabText` | color | `"#F0F6FC" \| "#1F2329"` | `"#E1E7ED" \| "#2F3339"` | 4 |
| `sessionPeopleCount`, `sessionDrinkRowName` | lineHeight | `<missing>` | `20 \| 27 \| 28` | 5 |
| `sessionPeopleCount`, `periodHeaderLabelText` | fontSize | `15 \| 20.25 \| 21` | `17 \| 19` | 4 |
| `sessionPeopleCount`, `sidebarLinkTextBold` | fontSize | `15 \| 20.25 \| 21` | `<missing>` | 4 |
| `sessionPeopleCount`, `textLoading` | fontSize | `15 \| 20.25 \| 21` | `17 \| 19` | 4 |
| `sessionPeopleCount`, `tipJarReceiptTitle` | lineHeight | `<missing>` | `20 \| 27 \| 28` | 5 |
| `drinkWheelRowIcon`, `popoverMenuIcon` | justifyContent | `<missing>` | `"center"` | 2 |
| `servingStepperRow`, `peopleRow` | paddingHorizontal | `<missing>` | `20` | 4 |
| `sessionDrinkRowName`, `tipJarTierPrice` | marginTop | `<missing>` | `2` | 6 |
| `swipeRevealActionText`, `textMicro` | fontWeight | `"700"` | `"400"` | 4 |
| `popoverMenuIcon`, `touchableButtonImage` | height | `<missing>` | `40` | 3 |
| `rightLabelMenuItem`, `mutedTextLabel` | lineHeight | `<missing>` | `18 \| 24` | 2 |
| `onboardingNavigatorOuterView`, `sessionsCalendarDayNameCell` | justifyContent | `"center"` | `<missing>` | 2 |
| `periodHeaderLabelText`, `sidebarLinkTextBold` | fontSize | `17 \| 19` | `<missing>` | 4 |
| `sessionsCalendarWeekCell`, `sessionsCalendarDayNameCell` | justifyContent | `"center"` | `<missing>` | 2 |
| `sessionsCalendarDayNameText`, `sessionsCalendarMonthLabelText` | marginRight | `<missing>` | `8` | 7 |
| `sessionsCalendarDayNameText`, `sessionsCalendarMonthLabelTotal` | marginLeft | `<missing>` | `8` | 7 |
| `sessionsCalendarLoadingRowText`, `furtherDetailsText` | marginLeft | `8` | `<missing>` | 5 |
| `sidebarLinkTextBold`, `textStrong` | color | `"#F0F6FC" \| "#1F2329"` | `<missing>` | 3 |
| `sidebarLinkTextBold`, `textLoading` | fontSize | `<missing>` | `17 \| 19` | 4 |
| `textLabel`, `mutedTextLabel` | color | `"#F0F6FC" \| "#1F2329"` | `"#E1E7ED" \| "#2F3339"` | 2 |
| `textLabel`, `label` | color | `"#F0F6FC" \| "#1F2329"` | `<missing>` | 2 |
| `textLabelError`, `textLabelSupporting` | color | `"#FF4949"` | `"#E1E7ED" \| "#2F3339"` | 4 |
| `furtherDetailsText`, `textMicroSupporting` | lineHeight | `<missing>` | `14 \| 16` | 5 |
| `furtherDetailsText`, `textLabelSupporting` | fontSize | `11 \| 14.850000000000001 \| 17` | `13 \| 17.55 \| 19` | 4 |
| `mutedTextLabel`, `label` | color | `"#E1E7ED" \| "#2F3339"` | `<missing>` | 2 |
| `textMicro`, `textMicroSupporting` | color | `<missing>` | `"#E1E7ED" \| "#2F3339"` | 5 |
| `textHeadline`, `textHeadlineH1` | lineHeight | `32 \| 37` | `28 \| 32` | 6 |
| `textLabelSupporting`, `tipJarReceiptNote` | lineHeight | `<missing>` | `18 \| 24` | 5 |
| `textLabelSupporting`, `tipJarFinePrint` | lineHeight | `<missing>` | `18 \| 24` | 5 |
| `supporterTitle`, `tipJarTitle` | textAlign | `"center"` | `<missing>` | 6 |
| `tipJarReceiptTitle`, `tipJarTierPrice` | marginTop | `<missing>` | `2` | 6 |

## e. `StyleSheet.create` outside `src/styles`

By file: src/components/DateSelectorModal/Calendar.tsx 11, src/screens/Social/AddFriends/InviteCodeView.tsx 10, src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx 8, src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx 7, src/components/SessionPhotoViewer/index.tsx 5, src/screens/SharedSession/SessionInviteScreen.tsx 5, src/screens/Statistics/StatisticsScreenSkeleton.tsx 5, src/components/DateSelectorModal/index.tsx 4, src/components/Social/InviteAppDownloadButtons/index.tsx 4, src/components/Social/UserOverview.tsx 4, src/components/Statistics/StatsFilterToolbar/index.tsx 4, src/screens/Statistics/StatisticsTabs.tsx 4, src/screens/Statistics/tabs/PatternsTab.tsx 4, src/components/SessionsCalendar/WeekRow.tsx 3, src/components/TopTabBar.tsx 3, src/components/CountBadge.tsx 2, src/components/PushNotifications/PushNotificationBanner.tsx 2, src/components/QRCodePanel.tsx 2, src/components/Social/FriendRequestsRow.tsx 2, src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx 2, src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx 2, src/screens/DayOverview/DayOverviewScreen.tsx 2, src/screens/SharedSession/JoinSessionCodeScreen.tsx 2, src/screens/Social/FriendListScreen.tsx 2, src/components/SessionInvitesCard.tsx 1, src/components/SessionsCalendar/WeekRowSkeleton.tsx 1, src/components/SharedSession/JoinSessionEntry.tsx 1, src/components/SharedSession/JoinSessionLayout.tsx 1, src/components/Social/FriendListSectionHeader.tsx 1, src/components/Social/NoFriendInfo.tsx 1, src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx 1, src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx 1, src/screens/SessionsCalendar/SessionsCalendarScreen.tsx 1, src/screens/Social/AddFriendScreen.tsx 1, src/screens/Social/SocialScreen.tsx 1, src/screens/Statistics/tabs/TrendsTab.tsx 1.

| Place | Key | Text | Exact equivalent |
| --- | --- | --- | --- |
| src/components/CountBadge.tsx:11 | `badge` | `{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, justifyContent: 'center', alignItems: 'center', }` | none |
| src/components/CountBadge.tsx:19 | `badgeText` | `{ fontSize: 11, fontWeight: '700', textAlign: 'center', }` | none |
| src/components/DateSelectorModal/Calendar.tsx:42 | `header` | `{ height: 50, flexDirection: 'row', alignItems: 'center', }` | none |
| src/components/DateSelectorModal/Calendar.tsx:51 | `headerTitleWrapper` | `{ flex: 1, }` | `flex1` or `sessionsCalendarWeekCellBlank` |
| src/components/DateSelectorModal/Calendar.tsx:54 | `headerTitle` | `{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', }` | `flexRow` + `justifyContentCenter` + `alignItemsCenter` |
| src/components/DateSelectorModal/Calendar.tsx:61 | `headerTitleChevronSpacer` | `{ width: 16, }` | none |
| src/components/DateSelectorModal/Calendar.tsx:64 | `overview` | `{ height: OVERVIEW_HEIGHT, }` | none |
| src/components/DateSelectorModal/Calendar.tsx:67 | `weeks` | `{ height: WEEKS_HEIGHT, }` | none |
| src/components/DateSelectorModal/Calendar.tsx:70 | `yearBlock` | `{ height: YEAR_BLOCK_HEIGHT, }` | none |
| src/components/DateSelectorModal/Calendar.tsx:73 | `yearLabel` | `{ height: YEAR_LABEL_HEIGHT, justifyContent: 'flex-end', paddingHorizontal: 8, paddingBottom: 4, }` | none |
| src/components/DateSelectorModal/Calendar.tsx:79 | `monthGrid` | `{ flexDirection: 'row', flexWrap: 'wrap', }` | `flexRow` + `flexWrap` |
| src/components/DateSelectorModal/Calendar.tsx:83 | `monthCell` | `{ width: '33.33%', height: MONTH_CELL_HEIGHT, justifyContent: 'center', alignItems: 'center', }` | none |
| src/components/DateSelectorModal/Calendar.tsx:89 | `monthPill` | `{ minWidth: 72, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, alignItems: 'center', justifyContent: 'center', }` | none |
| src/components/DateSelectorModal/index.tsx:13 | `container` | `{ padding: 16, rowGap: 12, borderRadius: variables.componentBorderRadiusLarge, borderWidth: 1, }` | none |
| src/components/DateSelectorModal/index.tsx:19 | `title` | `{ fontWeight: '600', }` | none |
| src/components/DateSelectorModal/index.tsx:22 | `actions` | `{ flexDirection: 'row', columnGap: 8, justifyContent: 'flex-end', }` | none |
| src/components/DateSelectorModal/index.tsx:27 | `button` | `{ minWidth: 96, }` | none |
| src/components/PushNotifications/PushNotificationBanner.tsx:21 | `container` | `{ position: 'absolute', left: 12, right: 12, zIndex: 1000, }` | none |
| src/components/PushNotifications/PushNotificationBanner.tsx:27 | `banner` | `{ borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 12, shadowOffset: {width: 0, height: 2}, shadowOpacity: 0.15, shadowRadius: 8, elevation: 6, }` | none |
| src/components/QRCodePanel.tsx:16 | `panel` | `{ padding: QR_PANEL_PADDING, borderRadius: 14, }` | none |
| src/components/QRCodePanel.tsx:20 | `logo` | `{ position: 'absolute', }` | `pAbsolute` |
| src/components/SessionInvitesCard.tsx:46 | `declineButton` | `{ width: variables.componentSizeSmall, height: variables.componentSizeSmall, borderRadius: variables.componentSizeSmall / 2, }` | none |
| src/components/SessionPhotoViewer/index.tsx:46 | `bar` | `{ height: BAR_HEIGHT, paddingHorizontal: BAR_INSET, flexDirection: 'row', alignItems: 'center', }` | none |
| src/components/SessionPhotoViewer/index.tsx:52 | `button` | `{ width: BUTTON_SIZE, height: BUTTON_SIZE, alignItems: 'center', justifyContent: 'center', }` | none |
| src/components/SessionPhotoViewer/index.tsx:58 | `count` | `{ flex: 1, textAlign: 'center', }` | by value only: `flex1` + `textAlignCenter` |
| src/components/SessionPhotoViewer/index.tsx:62 | `numbers` | `{ paddingHorizontal: NUMBER_INSET, }` | `ph4` or `colorPaletteEditButton` |
| src/components/SessionPhotoViewer/index.tsx:65 | `scale` | `{ marginTop: SCALE_GAP, borderRadius: SCALE_RADIUS, overflow: 'hidden', }` | none |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:62 | `root` | `{ flex: 1, overflow: 'hidden', }` | `flex1` + `overflowHidden` or `sessionNumberPieceClip` |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:67 | `background` | `{ ...StyleSheet.absoluteFillObject, backgroundColor: colors.black, }` | none |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:72 | `chrome` | `{ zIndex: 1, }` | `sessionRejectionToastPlace` |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:75 | `stage` | `{ flex: 1, }` | `flex1` or `sessionsCalendarWeekCellBlank` |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:78 | `strip` | `{ flexDirection: 'row', height: '100%', }` | `flexRow` + `h100` |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:84 | `page` | `{ alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', }` | by value only: `justifyContentCenter` + `alignItemsCenter` + `pointerEventsNone` |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:89 | `loading` | `{ ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, }` | none |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:95 | `failed` | `{ color: colors.white, textAlign: 'center', }` | by value only: `appleSignInButtonLabel` + `textAlignCenter` |
| src/components/SessionsCalendar/WeekRow.tsx:28 | `text` | `{...FontUtils.fontFamily.platform.EXP_NEUE}` | `plainSectionTitle` |
| src/components/SessionsCalendar/WeekRow.tsx:29 | `unitsText` | `{lineHeight: variables.fontSizeNormalHeight}` | none |
| src/components/SessionsCalendar/WeekRow.tsx:32 | `pressed` | `{opacity: variables.pressDimValue}` | none |
| src/components/SessionsCalendar/WeekRowSkeleton.tsx:9 | `tile` | `{ width: variables.sessionsCalendarDaySize, height: variables.sessionsCalendarDaySize, borderRadius: variables.sessionsCalendarTileRadius, }` | none |
| src/components/SharedSession/JoinSessionEntry.tsx:17 | `line` | `{ minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 12, marginTop: 8, gap: 12, }` | none |
| src/components/SharedSession/JoinSessionLayout.tsx:13 | `column` | `{ width: '100%', maxWidth: 420, alignItems: 'center', }` | none |
| src/components/Social/FriendListSectionHeader.tsx:14 | `header` | `{ minHeight: 36, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 16, paddingBottom: 6, }` | none |
| src/components/Social/FriendRequestsRow.tsx:30 | `card` | `{ minHeight: 56, marginHorizontal: 12, marginVertical: 4, borderRadius: 12, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, gap: 10, }` | none |
| src/components/Social/FriendRequestsRow.tsx:41 | `stackedAvatar` | `{ borderRadius: (variables.avatarSizeSmall + 2 * STACKED_AVATAR_BORDER) / 2, borderWidth: STACKED_AVATAR_BORDER, overflow: 'hidden', }` | none |
| src/components/Social/InviteAppDownloadButtons/index.tsx:26 | `divider` | `{ borderTopWidth: StyleSheet.hairlineWidth, }` | none |
| src/components/Social/InviteAppDownloadButtons/index.tsx:29 | `badgeRow` | `{ gap: 12, }` | `gap3` |
| src/components/Social/InviteAppDownloadButtons/index.tsx:33 | `appStoreBadge` | `{ height: BADGE_HEIGHT, aspectRatio: 450 / 133, }` | none |
| src/components/Social/InviteAppDownloadButtons/index.tsx:37 | `googlePlayBadge` | `{ height: BADGE_HEIGHT, aspectRatio: 450 / 132, }` | none |
| src/components/Social/NoFriendInfo.tsx:17 | `content` | `{ width: '100%', maxWidth: 360, }` | none |
| src/components/Social/UserOverview.tsx:25 | `row` | `{ minHeight: 72, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 14, }` | none |
| src/components/Social/UserOverview.tsx:33 | `text` | `{ flex: 1, minWidth: 0, gap: 3, }` | none |
| src/components/Social/UserOverview.tsx:38 | `nameLine` | `{ flexDirection: 'row', alignItems: 'center', gap: 4, }` | `flexRow` + `alignItemsCenter` + `gap1` |
| src/components/Social/UserOverview.tsx:43 | `statusLine` | `{ flexDirection: 'row', alignItems: 'center', gap: 5, }` | none |
| src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx:11 | `pill` | `{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', }` | none |
| src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:17 | `content` | `{ flexDirection: 'row', columnGap: 6, paddingVertical: 2, }` | none |
| src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:22 | `chip` | `{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', }` | none |
| src/components/Statistics/StatsFilterToolbar/index.tsx:15 | `container` | `{ paddingHorizontal: 16, paddingVertical: 8, rowGap: 8, borderBottomWidth: StyleSheet.hairlineWidth, }` | none |
| src/components/Statistics/StatsFilterToolbar/index.tsx:21 | `row` | `{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', columnGap: 8, }` | none |
| src/components/Statistics/StatsFilterToolbar/index.tsx:27 | `rangeWrapper` | `{ flex: 1, }` | `flex1` or `sessionsCalendarWeekCellBlank` |
| src/components/Statistics/StatsFilterToolbar/index.tsx:30 | `rightColumn` | `{ alignItems: 'flex-end', rowGap: 6, }` | none |
| src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:23 | `row` | `{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 6, rowGap: 6, }` | none |
| src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:29 | `pill` | `{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', minWidth: 44, }` | none |
| src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx:10 | `pill` | `{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', }` | none |
| src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:17 | `container` | `{ paddingHorizontal: 16, paddingVertical: 8, rowGap: 8, borderBottomWidth: StyleSheet.hairlineWidth, }` | none |
| src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:23 | `row` | `{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', columnGap: 8, }` | none |
| src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:29 | `segmented` | `{ flex: 1, height: 32, }` | none |
| src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:35 | `periodRow` | `{ flexDirection: 'row', alignItems: 'center', minHeight: 48, }` | `sessionNumberRow` or `periodHeader` |
| src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:40 | `periodSpacer` | `{ flex: 1, }` | `flex1` or `sessionsCalendarWeekCellBlank` |
| src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:43 | `periodNavButton` | `{ marginLeft: 6, }` | `periodHeaderNavButtonGap` or `sessionsCalendarCompactSkeletonNavButton` |
| src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:46 | `chipRow` | `{ flexDirection: 'row', columnGap: 8, }` | none |
| src/components/TopTabBar.tsx:30 | `tabBar` | `{ elevation: 0, shadowOpacity: 0, borderBottomWidth: StyleSheet.hairlineWidth, }` | none |
| src/components/TopTabBar.tsx:35 | `tabBarIndicator` | `{ height: 2, }` | none |
| src/components/TopTabBar.tsx:38 | `tabBarLabel` | `{ fontSize: 14, fontWeight: '600', textAlign: 'center', }` | none |
| src/screens/DayOverview/DayOverviewScreen.tsx:44 | `hidden` | `{opacity: 0}` | `opacity0` |
| src/screens/DayOverview/DayOverviewScreen.tsx:45 | `fab` | `{ position: 'absolute', right: 20, bottom: 20, }` | none |
| src/screens/SessionsCalendar/SessionsCalendarScreen.tsx:33 | `hidden` | `{opacity: 0}` | `opacity0` |
| src/screens/SharedSession/JoinSessionCodeScreen.tsx:25 | `content` | `{ maxWidth: 420, }` | none |
| src/screens/SharedSession/JoinSessionCodeScreen.tsx:29 | `codeInput` | `{ fontSize: 24, letterSpacing: 4, textAlign: 'center', }` | none |
| src/screens/SharedSession/SessionInviteScreen.tsx:63 | `content` | `{ maxWidth: 420, }` | none |
| src/screens/SharedSession/SessionInviteScreen.tsx:66 | `card` | `{ width: '100%', alignItems: 'center', paddingHorizontal: 16, paddingTop: 20, paddingBottom: 24, borderWidth: 1, borderRadius: variables.componentBorderRadiusCard, }` | none |
| src/screens/SharedSession/SessionInviteScreen.tsx:75 | `qrPanel` | `{ marginTop: 16, }` | `mt4` |
| src/screens/SharedSession/SessionInviteScreen.tsx:78 | `placeholder` | `{ alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, }` | `justifyContentCenter` + `alignItemsCenter` + `ph3` |
| src/screens/SharedSession/SessionInviteScreen.tsx:83 | `resetRow` | `{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, }` | none |
| src/screens/Social/AddFriends/InviteCodeView.tsx:56 | `content` | `{ maxWidth: 420, }` | none |
| src/screens/Social/AddFriends/InviteCodeView.tsx:59 | `pass` | `{ width: '100%', alignItems: 'center', borderWidth: 1, borderRadius: variables.componentBorderRadiusCard, overflow: 'hidden', }` | none |
| src/screens/Social/AddFriends/InviteCodeView.tsx:66 | `band` | `{ width: '100%', height: BAND_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', overflow: 'hidden', }` | none |
| src/screens/Social/AddFriends/InviteCodeView.tsx:74 | `bandGlyph` | `{ opacity: 0.18, }` | none |
| src/screens/Social/AddFriends/InviteCodeView.tsx:77 | `avatarRing` | `{ marginTop: -(AVATAR_SIZE / 2 + AVATAR_RING), borderWidth: AVATAR_RING, borderRadius: AVATAR_SIZE / 2 + AVATAR_RING, }` | none |
| src/screens/Social/AddFriends/InviteCodeView.tsx:82 | `avatar` | `{ width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2, }` | none |
| src/screens/Social/AddFriends/InviteCodeView.tsx:87 | `qrPanel` | `{ marginTop: 16, padding: 12, borderRadius: 14, }` | none |
| src/screens/Social/AddFriends/InviteCodeView.tsx:92 | `qrPlaceholder` | `{ alignItems: 'center', justifyContent: 'center', }` | `justifyContentCenter` + `alignItemsCenter` |
| src/screens/Social/AddFriends/InviteCodeView.tsx:96 | `linkRow` | `{ width: '100%', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, borderWidth: 1, borderRadius: 999, }` | none |
| src/screens/Social/AddFriends/InviteCodeView.tsx:106 | `linkText` | `{ flex: 1, }` | `flex1` or `sessionsCalendarWeekCellBlank` |
| src/screens/Social/AddFriendScreen.tsx:45 | `content` | `{ maxWidth: 420, }` | none |
| src/screens/Social/FriendListScreen.tsx:34 | `searchRow` | `{ flexDirection: 'row', alignItems: 'center', paddingRight: 8, }` | `flexRow` + `alignItemsCenter` + `pr2` |
| src/screens/Social/FriendListScreen.tsx:39 | `searchField` | `{ flex: 1, marginTop: 8, }` | `flex1` + `mt2` |
| src/screens/Social/SocialScreen.tsx:29 | `addFriendsPill` | `{ height: 36, paddingHorizontal: 14, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, }` | none |
| src/screens/Statistics/StatisticsScreenSkeleton.tsx:25 | `tabBar` | `{ flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, }` | none |
| src/screens/Statistics/StatisticsScreenSkeleton.tsx:29 | `tabItem` | `{ flex: 1, paddingVertical: 12, alignItems: 'center', }` | `flex1` + `alignItemsCenter` + `pv3` |
| src/screens/Statistics/StatisticsScreenSkeleton.tsx:34 | `tabIndicator` | `{ height: 2, width: '25%', }` | none |
| src/screens/Statistics/StatisticsScreenSkeleton.tsx:38 | `tabLabel` | `{ fontSize: 14, fontWeight: '600', textAlign: 'center', }` | none |
| src/screens/Statistics/StatisticsScreenSkeleton.tsx:43 | `sectionLabel` | `{ marginBottom: 4, }` | `mb1` |
| src/screens/Statistics/StatisticsTabs.tsx:107 | `container` | `{ flex: 1, }` | `flex1` or `sessionsCalendarWeekCellBlank` |
| src/screens/Statistics/StatisticsTabs.tsx:110 | `lazyPlaceholder` | `{ flex: 1, }` | `flex1` or `sessionsCalendarWeekCellBlank` |
| src/screens/Statistics/StatisticsTabs.tsx:113 | `lazyPlaceholderBody` | `{ paddingHorizontal: 12, paddingTop: 16, }` | `ph3` + `pt4` |
| src/screens/Statistics/StatisticsTabs.tsx:117 | `lazyPlaceholderGap` | `{ height: 16, }` | `sessionFeedGap` |
| src/screens/Statistics/tabs/PatternsTab.tsx:34 | `scroll` | `{ flex: 1, }` | `flex1` or `sessionsCalendarWeekCellBlank` |
| src/screens/Statistics/tabs/PatternsTab.tsx:37 | `scrollContent` | `{ paddingBottom: 32, paddingHorizontal: 16, }` | `ph4` + `pb8` |
| src/screens/Statistics/tabs/PatternsTab.tsx:41 | `histogramRow` | `{ flexDirection: 'row', gap: 8, }` | `flexRow` + `gap2` |
| src/screens/Statistics/tabs/PatternsTab.tsx:45 | `histogramCell` | `{ flex: 1, }` | `flex1` or `sessionsCalendarWeekCellBlank` |
| src/screens/Statistics/tabs/TrendsTab.tsx:19 | `container` | `{ flexGrow: 1, paddingHorizontal: 12, paddingBottom: 24, }` | none |

## f. Inline style objects

How they reach the prop: direct 257, local constant 14, useMemo 6, module constant 5, function 4, typed as a style 3.

### Static: the same on every render, apart from the theme

| Place | Prop | Text | Exact equivalent |
| --- | --- | --- | --- |
| src/App.tsx:34 | GestureHandlerRootView.style | `{flex: 1}` | `flex1` or `sessionsCalendarWeekCellBlank` |
| src/components/Button/index.tsx:373 | PressableWithFeedback.wrapperStyle | `{...styles.cursorDisabled, ...styles.noSelect}` | by value only: `cursorDisabled` + `noSelect` |
| src/components/Charts/BarList/BarList.tsx:70 | View.style | `{height: ROW_HEIGHT}` | none |
| src/components/Charts/BarList/BarList.tsx:81 | View.style | `{ height: TRACK_HEIGHT, borderRadius: TRACK_HEIGHT / 2, backgroundColor: theme.border, overflow: 'hidden', }` | none |
| src/components/Charts/BarList/BarList.tsx:98 | Text.style | `{width: 34}` | none |
| src/components/Charts/ChartCard/ChartCard.tsx:28 | View.style | `{ backgroundColor: theme.highlightBG, borderRadius: 12, }` | by value only: `br3` + `highlightBG` |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:204 | View.style | `{height: 1, width: '100%', backgroundColor: fill}` | none |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:229 | View.style | `{ aspectRatio: 1, marginHorizontal: 1, backgroundColor: fill, borderRadius: 3, }` | none |
| src/components/Charts/ChartSkeleton/KpiRowSkeleton.tsx:46 | View.style | `{marginHorizontal: -4}` | none |
| src/components/Charts/DistributionBar/DistributionBar.tsx:42 | View.style | `{height: BAR_HEIGHT}` | none |
| src/components/Charts/DistributionBar/DistributionBar.tsx:54 | View.style | `{ height: BAR_HEIGHT, borderRadius: BAR_HEIGHT / 2, backgroundColor: theme.border, overflow: 'hidden', }` | none |
| src/components/Charts/KpiCard/KpiCardGroup.tsx:28 | View.style | `{marginHorizontal: -4}` | none |
| src/components/Charts/TrendLine/TrendLine.tsx:166 | View.style | `{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row', }` | none |
| src/components/Charts/TrendLine/TrendLine.tsx:180 | PressableWithoutFeedback.style | `{flex: 1, minWidth: MIN_TAP_TARGET}` | none |
| src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:34 | View.style | `{columnGap: 14, rowGap: 6}` | none |
| src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:36 | View.style | `{columnGap: 6}` | none |
| src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:38 | View.style | `{ width: 12, height: 10, borderRadius: 2, backgroundColor: barFill, }` | none |
| src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:51 | View.style | `{columnGap: 6}` | none |
| src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:53 | View.style | `{ width: 16, height: 2.5, borderRadius: 2, backgroundColor: trendStroke, }` | none |
| src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:67 | View.style | `{columnGap: 6}` | none |
| src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:69 | View.style | `{columnGap: 2}` | none |
| src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:71 | View.style | `{width: 4, height: 2, backgroundColor: comparisonStroke}` | none |
| src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:74 | View.style | `{width: 4, height: 2, backgroundColor: comparisonStroke}` | none |
| src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:77 | View.style | `{width: 4, height: 2, backgroundColor: comparisonStroke}` | none |
| src/components/CountBadge.tsx:39 | View.style | `{backgroundColor: theme.success}` | `badgeSuccess` or `captureChipSelected` or `tipJarTierDiscSelected` |
| src/components/CountBadge.tsx:41 | Text.style | `{color: theme.textLight}` | `buttonDangerText` or `textWhite` |
| src/components/DateSelectorModal/Calendar.tsx:249 | PressableWithFeedback.style | `{backgroundColor: theme.appColor}` | `badgeSuccess` or `captureChipSelected` or `tipJarTierDiscSelected` |
| src/components/DateSelectorModal/index.tsx:61 | View.style | `{backgroundColor: componentBG, borderColor: border}` | by value only: `paletteWeekPreviewSurface` + `borderColorTheme` |
| src/components/DeletedSessionBar/useFloatingBarPlace.ts:63 | DeletedSessionBar.style | `{ bottom: variables.bottomTabHeight + START_BUTTON_GAP + LEVEL_WITH_BUTTON, }` | none |
| src/components/DrinkingSessionWindow/SessionDetailsTab.tsx:266 | MenuItem.titleStyle | `{...styles.plainSectionTitle, ...styles.textDanger}` | by value only: `plainSectionTitle` + `textDanger` |
| src/components/ElapsedTime.tsx:18 | Text.style | `{fontVariant: ['tabular-nums']}` | none |
| src/components/EnvironmentBadge.tsx:36 | Badge.textStyles | `{fontWeight: '700'}` | `textBold` |
| src/components/Icon/IconWrapperStyles/index.ios.ts:3 | View.style | `{ top: 1, }` | none |
| src/components/Icon/IconWrapperStyles/index.ts:3 | View.style | `{ top: 2, }` | none |
| src/components/Info/HomeBanner.tsx:57 | PressableWithFeedback.style | `{backgroundColor: theme.cardSoftBG, borderRadius: 12}` | none |
| src/components/Info/HomeBanner.tsx:65 | View.style | `{ width: DOT_SIZE, height: DOT_SIZE, borderRadius: DOT_SIZE / 2, backgroundColor: theme.danger, }` | by value only: `badgeDanger` + `sessionPhotoDot` |
| src/components/Info/HomeBanner.tsx:80 | Text.style | `{color: theme.danger}` | `textDanger` |
| src/components/Items/MonthlyOverviewCard.tsx:193 | PressableWithFeedback.style, View.style | `{backgroundColor: theme.cardSoftBG, borderRadius: 12}` | none |
| src/components/LinkAnimation.tsx:163 | View.style | `{height: ICON_SIZE * 2, gap: 16}` | none |
| src/components/LinkAnimation.tsx:217 | View.style | `{height: ICON_SIZE * 2, width: ICON_SIZE * 4}` | none |
| src/components/LinkAnimation.tsx:224 | Animatable.View.style | `{position: 'absolute'}` | `pAbsolute` |
| src/components/LinkAnimation.tsx:238 | Animatable.View.style | `{position: 'absolute'}` | `pAbsolute` |
| src/components/LinkAnimation.tsx:252 | Animatable.View.style | `{position: 'absolute'}` | `pAbsolute` |
| src/components/LiveSessionCard.tsx:97 | View.style | `{backgroundColor: theme.cardSoftBG, borderRadius: CARD_RADIUS}` | none |
| src/components/LiveSessionCard.tsx:117 | View.style | `{ width: LIVE_DOT_SIZE, height: LIVE_DOT_SIZE, borderRadius: LIVE_DOT_SIZE / 2, backgroundColor: theme.danger, }` | by value only: `badgeDanger` + `sessionPhotoDot` |
| src/components/LiveSessionCard.tsx:129 | Text.style | `{color: theme.danger}` | `textDanger` |
| src/components/LiveSessionCard.tsx:163 | Text.style | `{color: theme.danger}` | `textDanger` |
| src/components/LiveSessionCard.tsx:205 | PressableWithFeedback.wrapperStyle | `{minWidth: QUICK_ADD_MIN_WIDTH}` | none |
| src/components/LiveSessionCard.tsx:211 | PressableWithFeedback.style | `{ backgroundColor: theme.buttonDefaultBG, borderRadius: QUICK_ADD_RADIUS, }` | by value only: `br2` + `sessionTabActive` |
| src/components/MenuItem.tsx:334 | Text.style | `{...styles.userSelectNone}` | `userSelectNone` |
| src/components/Modal/BaseModal.tsx:258 | Animated.View.style | `{ backgroundColor: theme.transparent, borderWidth: 0, boxShadow: undefined, }` | none |
| src/components/Modal/BaseModal.tsx:273 | View.style | `{zIndex: 1}` | `sessionRejectionToastPlace` |
| src/components/Modal/ReanimatedModal/Container/index.web.tsx:83 | Animated.View.style | `{zIndex: 1}` | `sessionRejectionToastPlace` |
| src/components/Modal/ReanimatedModal/index.tsx:262 | KeyboardAvoidingView.style | `{margin: 0}` | `m0` |
| src/components/Modals/AccountSuspendedModal.tsx:55 | Modal.innerContainerStyle | `{flex: 1, boxShadow: 'none'}` | by value only: `flex1` + `boxShadowNone` |
| src/components/Modals/FullScreenModal.tsx:52 | Modal.innerContainerStyle | `{borderWidth: 0}` | none |
| src/components/ProfileImage.tsx:62 | View.style | `{overflow: 'hidden'}` | `overflowHidden` or `swipeRow` |
| src/components/ProfileImage.tsx:88 | View.style | `{backgroundColor: theme.appBG}` | `paletteWeekPreviewSurface` or `appBG` or `selectionListStickyHeader` |
| src/components/PushNotifications/PushNotificationBanner.tsx:84 | PressableWithFeedback.style | `{ backgroundColor: theme.cardBG, borderColor: theme.border, shadowColor: theme.shadow, }` | none |
| src/components/QRCodePanel.tsx:61 | View.style | `{backgroundColor: theme.white}` | none |
| src/components/SafeArea/index.ios.tsx:23 | SafeAreaView.style | `{backgroundColor: theme.splashBG}` | `badgeSuccess` or `captureChipSelected` or `tipJarTierDiscSelected` |
| src/components/SessionFeed/SessionFeedCaption.tsx:36 | Text.style, TextLines.style | `{color: theme.icon}` | none |
| src/components/SessionFeed/SessionFeedPhotos.tsx:167 | Text.style | `{color: theme.white}` | `appleSignInButtonLabel` |
| src/components/SessionFeed/SessionFeedWho.tsx:58 | View.style | `{ width: LIVE_DOT_SIZE, height: LIVE_DOT_SIZE, borderRadius: LIVE_DOT_SIZE / 2, backgroundColor: theme.danger, }` | by value only: `badgeDanger` + `sessionPhotoDot` |
| src/components/SessionInvitesCard.tsx:124 | PressableWithFeedback.style | `{backgroundColor: theme.buttonDefaultBG}` | `sessionTabActive` |
| src/components/SessionInvitesCard.tsx:350 | View.style | `{backgroundColor: theme.cardSoftBG, borderRadius: CARD_RADIUS}` | none |
| src/components/SessionNumberBlock.tsx:155 | Text.style | `{color: theme.white}` | `appleSignInButtonLabel` |
| src/components/SessionPhotoGallery/index.tsx:107 | View.style | `{ width: TILE_SIZE, height: TILE_SIZE, borderRadius: TILE_RADIUS, backgroundColor: theme.cardSoftBG, }` | none |
| src/components/SessionPhotoGallery/index.tsx:114 | View.style | `{borderWidth: 2, borderColor: theme.danger}` | none |
| src/components/SessionPhotoGallery/index.tsx:125 | Image.style | `{width: TILE_SIZE, height: TILE_SIZE}` | none |
| src/components/SessionPhotoGallery/index.tsx:131 | View.style | `{ top: 0, right: 0, bottom: 0, left: 0, backgroundColor: theme.appBG, opacity: UPLOAD_SCRIM_OPACITY, }` | none |
| src/components/SessionPhotoGallery/index.tsx:146 | View.style | `{top: 0, right: 0, bottom: 0, left: 0}` | none |
| src/components/SessionPhotoGallery/index.tsx:163 | View.style | `{ left: 0, right: 0, bottom: 0, height: PROGRESS_HEIGHT, backgroundColor: theme.border, }` | none |
| src/components/SessionPhotoGallery/index.tsx:192 | PressableWithFeedback.style | `{ top: 0, right: 0, borderBottomLeftRadius: TILE_RADIUS, backgroundColor: theme.appBG, }` | none |
| src/components/SessionPhotoGallery/index.tsx:314 | View.style | `{ width: TILE_SIZE, height: TILE_SIZE, borderRadius: TILE_RADIUS, backgroundColor: theme.cardSoftBG, }` | none |
| src/components/SessionPhotoGallery/index.tsx:441 | PressableWithFeedback.style | `{ width: TILE_SIZE, height: TILE_SIZE, borderRadius: TILE_RADIUS, backgroundColor: theme.cardSoftBG, }` | none |
| src/components/SessionPhotoGallery/index.tsx:451 | Image.style | `{width: TILE_SIZE, height: TILE_SIZE}` | none |
| src/components/SessionPhotoGallery/index.tsx:461 | View.style | `{ right: 0, bottom: 0, borderTopLeftRadius: TILE_RADIUS, backgroundColor: theme.appBG, }` | none |
| src/components/SessionPhotoGallery/index.tsx:497 | PressableWithFeedback.style | `{ width: TILE_SIZE, height: TILE_SIZE, borderRadius: TILE_RADIUS, }` | none |
| src/components/SessionPhotoViewer/index.tsx:248 | Text.style | `{color: theme.white}` | `appleSignInButtonLabel` |
| src/components/SessionsCalendar/DayDrillDownSheet.tsx:108 | GestureHandlerRootView.style | `{minHeight: 240, maxHeight: 560}` | none |
| src/components/SessionsCalendar/DayOverviewListView.tsx:150 | FlashList.contentContainerStyle | `{flexGrow: 1}` | `flexGrow1` |
| src/components/SessionsCalendar/SessionsCalendarCompactSkeleton.tsx:49 | View.style | `{backgroundColor: theme.componentBG}` | `paletteWeekPreviewSurface` or `appBG` or `selectionListStickyHeader` |
| src/components/SessionsCalendar/SessionsCalendarSkeleton.tsx:34 | View.style | `{backgroundColor: theme.appBG}` | `paletteWeekPreviewSurface` or `appBG` or `selectionListStickyHeader` |
| src/components/SessionsCalendar/WeekRowSkeleton.tsx:53 | View.style | `{backgroundColor: theme.skeletonBase}` | none |
| src/components/SharedSession/JoinSessionEntry.tsx:57 | Text.style | `{color: theme.icon}` | none |
| src/components/SharedSession/JoinSessionEntry.tsx:59 | Text.style | `{color: theme.text}` | `sessionTabTextActive` or `textPlainColor` or `tipJarTierNameSelected` |
| src/components/SignInButtons/AppleSignIn/index.ios.tsx:148 | AppleButton.style | `{height: 48, width: '100%'}` | none |
| src/components/SignInButtons/GoogleSignIn/index.tsx:198 | View.style | `{position: 'relative', overflow: 'hidden'}` | `overflowHidden` + `pRelative` |
| src/components/SignInButtons/GoogleSignIn/index.tsx:215 | div.style | `{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0, }` | none |
| src/components/Social/FriendListSectionHeader.tsx:51 | Text.style | `{color: theme.icon}` | none |
| src/components/Social/FriendRequestsRow.tsx:101 | PressableWithFeedback.style | `{backgroundColor: theme.cardSoftBG}` | none |
| src/components/Social/InviteAppDownloadButtons/index.tsx:88 | View.style | `{borderTopColor: theme.border}` | none |
| src/components/SplashScreenHider/index.native.tsx:174 | Image.style | `{width: LOGO_SIZE, height: LOGO_SIZE}` | none |
| src/components/SplashScreenHider/index.native.tsx:185 | ImageSVG.style | `{width: LOGO_SIZE, height: LOGO_SIZE}` | none |
| src/components/Statistics/StatsFilterToolbar/index.tsx:91 | View.style | `{backgroundColor: appBG, borderBottomColor: border}` | none |
| src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:72 | View.style | `{backgroundColor: theme.appBG, borderBottomColor: theme.border}` | none |
| src/components/TextInput/BaseTextInput/index.tsx:425 | InputComponent.style | `{ boxSizing: 'content-box', height: undefined, ...styles.overflowAuto, }` | none |
| src/components/TipJarPromptCard.tsx:111 | View.style | `{backgroundColor: theme.cardSoftBG, borderRadius: 12}` | none |
| src/components/TopTabBar.tsx:90 | TabBar.style | `{backgroundColor: theme.appBG, borderBottomColor: theme.border}` | none |
| src/components/TopTabBar.tsx:94 | TabBar.indicatorStyle | `{backgroundColor: theme.success}` | `badgeSuccess` or `captureChipSelected` or `tipJarTierDiscSelected` |
| src/components/TransparentOverlay/TransparentOverlay.tsx:35 | PressableWithoutFeedback.style | `{ backgroundColor: 'rgba(0, 0, 0, 0.005)', }` | none |
| src/components/VerifyEmailModal.tsx:411 | Modal.innerContainerStyle | `{ flex: 1, boxShadow: 'none', }` | by value only: `flex1` + `boxShadowNone` |
| src/components/WebView/index.website.tsx:17 | iframe.style | `{flex: 1, width: '100%', height: '100%', border: 0}` | none |
| src/Kiroku.tsx:51 | View.style | `{ ...StyleSheet.absoluteFillObject, backgroundColor: colors.yellowStrong, zIndex: 19, }` | none |
| src/libs/Navigation/AppNavigator/createModalCardStyleInterpolator.ts:57 | {containerStyle} | `{ overflow: 'hidden', }` | `overflowHidden` or `swipeRow` |
| src/libs/Navigation/AppNavigator/defaultScreenOptions.ts:4 | {cardStyle} | `{ overflow: 'visible', flex: 1, }` | `flex1` + `overflowVisible` |
| src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:131 | {cardStyle} | `{backgroundColor: 'transparent'}` | `bgTransparent` |
| src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:169 | {cardStyle} | `{ ...StyleUtils.getNavigationModalCardStyle(), backgroundColor: 'transparent', width: '100%', top: 0, left: 0, position: 'fixed' as ViewStyle['position'], }` | none |
| src/libs/Navigation/AppNavigator/Navigators/BottomTabNavigator.tsx:52 | {sceneStyle} | `{backgroundColor: theme.appBG}` | `paletteWeekPreviewSurface` or `appBG` or `selectionListStickyHeader` |
| src/libs/Navigation/guards/TermsReConsentGuard.tsx:70 | Modal.innerContainerStyle | `{ boxShadow: 'none', borderRadius: 16, paddingBottom: 20, }` | none |
| src/screens/DayOverview/DayOverviewSkeleton.tsx:18 | View.style | `{backgroundColor: theme.appBG}` | `paletteWeekPreviewSurface` or `appBG` or `selectionListStickyHeader` |
| src/screens/DayOverview/DayOverviewSkeleton.tsx:37 | View.style | `{minHeight: 84, borderRadius: 8, backgroundColor: theme.cardBG}` | none |
| src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:144 | View.style | `{left: 0, right: 0, bottom: 0, paddingTop: SHADE_ABOVE_ROW}` | none |
| src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:169 | SessionNumberBlock.scaleStyle | `{marginTop: SCALE_GAP}` | none |
| src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:226 | Text.style | `{color: theme.white}` | `appleSignInButtonLabel` |
| src/screens/DrinkingSession/FriendSessionSummary/index.tsx:205 | SessionNumberBlock.scaleStyle | `{marginTop: 10}` | none |
| src/screens/DrinkingSession/FriendSessionSummary/index.tsx:209 | View.style | `{height: BEFORE_DRINKS}` | none |
| src/screens/DrinkingSession/FriendSessionSummary/index.tsx:267 | PressableWithFeedback.style | `{ minHeight: REPORT_ROW_HEIGHT, borderRadius: variables.componentBorderRadiusCard, backgroundColor: theme.cardBG, }` | none |
| src/screens/DrinkingSession/FriendSessionSummary/SessionOwnerRow.tsx:43 | View.style | `{gap: AVATAR_GAP}` | `gap3` |
| src/screens/DrinkingSession/FriendSessionSummary/SessionOwnerRow.tsx:48 | View.style | `{gap: BADGE_GAP}` | `gap2` or `sessionVisibilityChoices` |
| src/screens/DrinkingSession/FriendSessionSummary/SessionOwnerRow.tsx:60 | View.style | `{ width: LIVE_DOT_SIZE, height: LIVE_DOT_SIZE, borderRadius: LIVE_DOT_SIZE / 2, backgroundColor: theme.danger, }` | by value only: `badgeDanger` + `sessionPhotoDot` |
| src/screens/DrinkingSession/SessionSummaryScreen.tsx:251 | View.style | `{borderRadius: variables.componentBorderRadiusNormal}` | `br2` |
| src/screens/ErrorScreen/NotFoundScreen.tsx:25 | View.style | `{backgroundColor: theme.appBG}` | `paletteWeekPreviewSurface` or `appBG` or `selectionListStickyHeader` |
| src/screens/HomeScreen.tsx:395 | SessionFeed.contentContainerStyle | `{paddingBottom: startButtonBottom}` | `pb4` |
| src/screens/HomeScreen.tsx:408 | ScrollView.contentContainerStyle | `{paddingBottom: startButtonBottom}` | `pb4` |
| src/screens/HomeScreen.tsx:415 | OfflineIndicator.style | `{marginBottom: bottomTabBarHeight}` | `mb0` |
| src/screens/HomeScreen.tsx:423 | View.style | `{bottom: startButtonBottom}` | none |
| src/screens/Settings/Account/ConnectedAccountsScreen.tsx:443 | View.style | `{borderWidth: 1, borderColor: theme.border}` | none |
| src/screens/Settings/SettingsScreen.tsx:193 | {sectionStyle} | `{ ...styles.pt4, }` | `pt4` |
| src/screens/Settings/SettingsScreen.tsx:310 | ScrollView.contentContainerStyle | `{paddingBottom: bottomTabBarHeight}` | `pb0` |
| src/screens/Settings/SettingsScreen.tsx:321 | OfflineIndicator.style | `{marginBottom: bottomTabBarHeight}` | `mb0` |
| src/screens/SharedSession/SessionInviteScreen.tsx:372 | View.style | `{backgroundColor: theme.cardBG, borderColor: theme.border}` | by value only: `borderColorTheme` + `highlightBG` |
| src/screens/Social/AddFriends/InviteCodeView.tsx:116 | View.style | `{backgroundColor: theme.appColor}` | `badgeSuccess` or `captureChipSelected` or `tipJarTierDiscSelected` |
| src/screens/Social/AddFriends/InviteCodeView.tsx:279 | View.style | `{backgroundColor: theme.cardBG, borderColor: theme.border}` | by value only: `borderColorTheme` + `highlightBG` |
| src/screens/Social/AddFriends/InviteCodeView.tsx:285 | View.style | `{borderColor: theme.cardBG, backgroundColor: theme.cardBG}` | none |
| src/screens/Social/AddFriends/InviteCodeView.tsx:340 | PressableWithFeedback.style | `{borderColor: theme.border}` | `borderColorTheme` |
| src/screens/Social/AddFriendScreen.tsx:250 | Text.style | `{color: theme.danger}` | `textDanger` |
| src/screens/Social/SocialScreen.tsx:54 | PressableWithFeedback.style | `{backgroundColor: theme.appColor}` | `badgeSuccess` or `captureChipSelected` or `tipJarTierDiscSelected` |
| src/screens/Social/SocialScreen.tsx:65 | Text.style | `{color: theme.textOnBrand}` | `supporterCtaText` or `tipJarCtaText` |
| src/screens/Social/SocialScreen.tsx:118 | View.style | `{paddingBottom: bottomTabBarHeight}` | `pb0` |
| src/screens/Social/SocialScreen.tsx:121 | OfflineIndicator.style | `{marginBottom: bottomTabBarHeight}` | `mb0` |
| src/screens/Statistics/StatisticsScreen.tsx:74 | OfflineIndicator.style | `{marginBottom: bottomTabBarHeight}` | `mb0` |
| src/screens/Statistics/StatisticsScreenSkeleton.tsx:73 | View.style | `{ backgroundColor: theme.appBG, borderBottomColor: theme.border, }` | none |
| src/screens/Statistics/StatisticsScreenSkeleton.tsx:91 | View.style | `{backgroundColor: theme.success}` | `badgeSuccess` or `captureChipSelected` or `tipJarTierDiscSelected` |
| src/screens/Statistics/StatisticsTabs.tsx:195 | {sceneStyle} | `{paddingBottom: bottomTabBarHeight}` | `pb0` |
| src/screens/Statistics/StatisticsTabs.tsx:202 | TabView.style | `{backgroundColor: theme.appBG}` | `paletteWeekPreviewSurface` or `appBG` or `selectionListStickyHeader` |
| src/screens/Statistics/StatsDrillDownSheet.tsx:142 | View.style | `{minHeight: 240, maxHeight: 560}` | none |
| src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:251 | Text.style | `{paddingHorizontal: 16}` | `ph4` or `colorPaletteEditButton` |
| src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:275 | View.style | `{columnGap: 8}` | none |
| src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:49 | View.style | `{columnGap: 14, rowGap: 6}` | none |
| src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:63 | View.style | `{columnGap: 6}` | none |
| src/screens/Statistics/tabs/breakdown/MiniLineChart.tsx:55 | View.style | `{ backgroundColor: theme.highlightBG, borderRadius: 10, }` | none |
| src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:137 | View.style | `{marginHorizontal: -4}` | none |
| src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:178 | View.style | `{marginHorizontal: -4}` | none |
| src/screens/Statistics/tabs/OverviewTab.tsx:66 | Text.style | `{color: theme.successHover}` | none |
| src/screens/Statistics/tabs/OverviewTab.tsx:242 | View.style | `{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 12, }` | none |
| src/screens/Statistics/tabs/PatternsTab.tsx:201 | ScrollView.style | `{backgroundColor: undefined}` | none |
| src/screens/Statistics/tabs/TrendsTab.tsx:110 | View.style | `{rowGap: 8}` | none |

### Dynamic: with a value that is only known while the app runs

| Place | Prop | Text | Depends on | Fixed properties |
| --- | --- | --- | --- | --- |
| src/components/Buttons/EnlargableImage.tsx:128 | Animated.Image.style | `{ width: layout.width, height: layout.height, transform: [ {translateX: positionAnimation.x}, {translateY: positionAnimation.y}, {scale: scaleAnimation}, ], resizeMode: 'cover', }` | `layout` | `resizeMode: 'cover'` |
| src/components/Charts/BarList/BarList.tsx:53 | View.style | `{height: items.length ? items.length * ROW_HEIGHT : ROW_HEIGHT}` | `items` |  |
| src/components/Charts/BarList/BarList.tsx:73 | Text.style | `{width: labelWidth}` | `labelWidth` |  |
| src/components/Charts/BarList/BarList.tsx:89 | View.style | `{ width: '${widthPercent}%', height: '100%', borderRadius: TRACK_HEIGHT / 2, backgroundColor: fill, }` | `items` | `height: '100%'`, `borderRadius: TRACK_HEIGHT / 2` |
| src/components/Charts/BaseChart/BaseChart.tsx:71 | View.style | `{height}` | `height` |  |
| src/components/Charts/BaseChart/BaseChart.tsx:130 | View.style | `{height}` | `height` |  |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:111 | View.style | `{height: resolvedHeight, width}` | `height` |  |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:119 | View.style | `{height: barHeight}` | `h` |  |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:134 | View.style | `{height: resolvedHeight, width}` | `height` |  |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:149 | View.style | `{height: resolvedHeight, width}` | `height` |  |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:174 | View.style | `{height: resolvedHeight, width}` | `height` |  |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:199 | View.style | `{height: resolvedHeight, width}` | `height` |  |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:219 | View.style | `{height: resolvedHeight, width}` | `height` |  |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:253 | View.style | `{ height: resolvedHeight, width, backgroundColor: cardFill, borderRadius: 12, }` | `height` | `backgroundColor: cardFill`, `borderRadius: 12` |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:287 | View.style | `{height: resolvedHeight, width}` | `height` |  |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:290 | View.style | `{ width: diameter, height: diameter, borderRadius: diameter / 2, borderWidth: 1, borderColor: fill, }` | `height` | `borderWidth: 1`, `borderColor: fill` |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:313 | View.style | `{height: resolvedHeight, width}` | `height` |  |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:319 | View.style | `{ width: outer, height: outer, borderRadius: outer / 2, backgroundColor: fill, }` | `height` | `backgroundColor: fill` |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:327 | View.style | `{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: cardFill, }` | `height` | `backgroundColor: cardFill` |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:371 | View.style | `{height, width: '100%'}` | `height` | `width: '100%'` |
| src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:380 | View.style | `{ width: cellSize - 1, height: cellSize - 1, margin: 0.5, backgroundColor: fill, borderRadius: 2, }` | `width` | `margin: 0.5`, `borderRadius: 2` |
| src/components/Charts/ChartSkeleton/KpiRowSkeleton.tsx:51 | View.style | `{width: itemWidth}` | `useWindowDimensions()` |  |
| src/components/Charts/ChartSkeleton/KpiRowSkeleton.tsx:56 | View.style | `{ height, backgroundColor: cardFill, borderRadius: 12, }` | `height` | `backgroundColor: cardFill`, `borderRadius: 12` |
| src/components/Charts/DistributionBar/DistributionBar.tsx:66 | View.style | `{ flexGrow: segment.value, flexBasis: 0, backgroundColor: segment.color, }` | `segment` | `flexBasis: 0` |
| src/components/Charts/DistributionBar/DistributionBar.tsx:83 | View.style | `{ width: 8, height: 8, borderRadius: 4, backgroundColor: segment.color, marginRight: 4, }` | `segment` | `width: 8`, `height: 8`, `borderRadius: 4`, `marginRight: 4` |
| src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:136 | View.style | `{width: '100%', height: totalHeight \|\| 8}` | `width` | `width: '100%'` |
| src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:145 | View.style | `{ position: 'absolute', left: 0, top: dow * cellSize, width: LABEL_GUTTER, height: cellSize, justifyContent: 'center', }` | `dow` | `position: 'absolute'`, `left: 0`, `width: LABEL_GUTTER`, `justifyContent: 'center'` |
| src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:157 | Canvas.style | `{ width: gridWidth, height: gridHeight, position: 'absolute', left: LABEL_GUTTER, top: 0, }` | `width` | `position: 'absolute'`, `left: LABEL_GUTTER`, `top: 0` |
| src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:183 | View.style | `{ position: 'absolute', left: LABEL_GUTTER + cell.hour * cellSize, top: cell.dow * cellSize, width: cellSize, height: cellSize, }` | `cell` | `position: 'absolute'` |
| src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:197 | View.style | `{ position: 'absolute', left: LABEL_GUTTER + hour * cellSize - 12, top: gridHeight + 2, width: 24, alignItems: 'center', }` | `hour` | `position: 'absolute'`, `width: 24`, `alignItems: 'center'` |
| src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:213 | View.style | `{ position: 'absolute', left: LABEL_GUTTER, top: 0, width: gridWidth, height: gridHeight, }` | `width` | `position: 'absolute'`, `left: LABEL_GUTTER`, `top: 0` |
| src/components/Charts/HourPolar/HourPolar.tsx:156 | View.style | `{ width: '100%', aspectRatio: 1, maxHeight: size, }` | `size` | `width: '100%'`, `aspectRatio: 1` |
| src/components/Charts/HourPolar/HourPolar.tsx:164 | Canvas.style | `{width: side, height: side, position: 'absolute'}` | `size` | `position: 'absolute'` |
| src/components/Charts/HourPolar/HourPolar.tsx:190 | View.style | `{ position: 'absolute', left: lx - 24, top: ly - 8, width: 48, alignItems: 'center', }` | `size` | `position: 'absolute'`, `width: 48`, `alignItems: 'center'` |
| src/components/Charts/HourPolar/HourPolar.tsx:218 | PressableWithoutFeedback.style | `{ position: 'absolute', left: ax - targetSize / 2, top: ay - targetSize / 2, width: targetSize, height: targetSize, }` | `size` | `position: 'absolute'` |
| src/components/Charts/HourPolar/HourPolar.tsx:234 | View.style | `{ position: 'absolute', left: 0, top: 0, width: side, height: side, }` | `size` | `position: 'absolute'`, `left: 0`, `top: 0` |
| src/components/Charts/KpiCard/KpiCard.tsx:138 | View.style | `{ backgroundColor: surface === 'soft' ? theme.cardSoftBG : theme.highlightBG, borderRadius: 12, minHeight: 96, }` | `surface` | `borderRadius: 12`, `minHeight: 96` |
| src/components/Charts/KpiCard/KpiCard.tsx:168 | Text.style | `{color: accentColor, fontSize: 24, lineHeight: 28}` | `accentColor` | `fontSize: 24`, `lineHeight: 28` |
| src/components/Charts/KpiCard/KpiCard.tsx:180 | Text.style | `{color: deltaColor}` | `deltaColor` |  |
| src/components/Charts/KpiCard/KpiCardGroup.tsx:33 | View.style | `{ width: widthPercent, paddingHorizontal: 4, paddingVertical: 4, }` | `useResponsiveLayout()` | `paddingHorizontal: 4`, `paddingVertical: 4` |
| src/components/DateSelectorModal/Calendar.tsx:381 | View.style | `{backgroundColor: bgColor}` | `bgColor` |  |
| src/components/DeletedSessionBar/useFloatingBarPlace.ts:68 | DeletedSessionBar.style | `{bottom: bottom + ADD_BUTTON_GAP + LEVEL_WITH_BUTTON}` | `useSafeAreaInsets()` |  |
| src/components/DevMenuButton/index.tsx:47 | View.style | `{top: insets.top + variables.spacing2}` | `useSafeAreaInsets()` |  |
| src/components/DrinkingSessionWindow/DrinkSheet.tsx:321 | View.style | `{maxHeight: windowHeight * MAX_HEIGHT_RATIO}` | `useWindowDimensions()` |  |
| src/components/DrinkingSessionWindow/SessionDrinksSheet.tsx:111 | GestureHandlerRootView.style | `{maxHeight: windowHeight * MAX_HEIGHT_RATIO}` | `useWindowDimensions()` |  |
| src/components/DrinkingSessionWindow/SessionPeopleButton.tsx:111 | View.style | `{zIndex: MAX_FACES - index}` | `index` |  |
| src/components/FeedIntro/index.tsx:93 | View.style | `{maxWidth: appWidth, paddingTop: insets.top}` | `useWindowDimensions()` |  |
| src/components/FeedIntro/index.tsx:139 | View.style | `{paddingBottom: Math.max(insets.bottom, MIN_BOTTOM_SPACE)}` | `useSafeAreaInsets()` |  |
| src/components/FillerView.tsx:16 | View.style | `{ height: fillerHeight, backgroundColor: theme.appBG, }` | `height` | `backgroundColor: theme.appBG` |
| src/components/ImageSVG/index.android.tsx:32 | Image.style | `{width, height}` | `width` |  |
| src/components/ImageSVG/index.ios.tsx:21 | Image.style | `{width, height}` | `width` |  |
| src/components/Info/HomeBanner.tsx:90 | Text.style | `{color: accent}` | `tone` |  |
| src/components/Items/MonthlyOverviewCard.tsx:94 | Text.style | `{color: accentColor, fontSize: 24, lineHeight: 28}` | `accentColor` | `fontSize: 24`, `lineHeight: 28` |
| src/components/Items/MonthlyOverviewCard.tsx:109 | Text.style | `{color: deltaColor}` | `deltaColor` |  |
| src/components/Modal/BaseModal.tsx:238 | Animated.View.style | `{ paddingLeft: safeAreaPaddingLeft ?? 0, paddingRight: safeAreaPaddingRight ?? 0, }` | `useSafeAreaInsets()` |  |
| src/components/Modal/ReanimatedModal/Backdrop/index.tsx:79 | View.style | `{backgroundColor, opacity: backdropOpacity}` | `style` |  |
| src/components/Modal/ReanimatedModal/Backdrop/index.web.tsx:46 | Animated.View.style | `{ opacity: backdropOpacity, animationName: {from: {opacity: 0}, to: {opacity: backdropOpacity}}, animationDuration: animationInTiming, animationTimingFunction: cssEasing, }` | `backdropOpacity` |  |
| src/components/Modal/ReanimatedModal/index.tsx:148 | Backdrop.style | `{ width: '100%', height: windowHeight, backgroundColor: backdropColor, }` | `useWindowDimensions()` | `width: '100%'` |
| src/components/Modal/ReanimatedModal/index.tsx:188 | Modal.style | `{zIndex: StyleSheet.flatten(style)?.zIndex}` | `style` |  |
| src/components/Modal/ReanimatedModal/utils.ts:20 | a value of a style type | `{ transform: [{translateX: '${100 * (1 - progress)}%'}], }` | `progress` |  |
| src/components/Modal/ReanimatedModal/utils.ts:24 | a value of a style type | `{ transform: [{translateY: '${100 * (1 - progress)}%'}], }` | `progress` |  |
| src/components/Modal/ReanimatedModal/utils.ts:28 | a value of a style type | `{opacity: progress}` | `progress` |  |
| src/components/ProfileImage.tsx:128 | EnlargableImage.imageStyle | `{tintColor: iconTint}` | `photoUrl` |  |
| src/components/PushNotifications/PushNotificationBanner.tsx:75 | Animated.View.style | `{top: insets.top + BANNER_TOP_OFFSET}` | `useSafeAreaInsets()` |  |
| src/components/QRCodePanel.tsx:66 | View.style | `{top: logoOffset, left: logoOffset}` | `size` |  |
| src/components/SafeAreaConsumer/index.android.tsx:37 | {safeAreaPaddingBottomStyle} | `{paddingBottom}` | `insets` |  |
| src/components/SafeAreaConsumer/index.tsx:24 | {safeAreaPaddingBottomStyle} | `{paddingBottom}` | `insets` |  |
| src/components/ScreenWrapper.tsx:280 | View.style | `{minHeight}` | `shouldEnableMinHeight` |  |
| src/components/ScreenWrapper.tsx:289 | KeyboardAvoidingView.style | `{maxHeight}` | `shouldEnableMaxHeight` |  |
| src/components/SessionFeed/NewSessionsButton.tsx:62 | Animated.View.style | `{bottom}` | `bottom` |  |
| src/components/SessionFeed/NewSessionsButton.tsx:65 | Animated.View.style | `{pointerEvents: isVisible ? 'box-none' : 'none'}` | `isVisible` |  |
| src/components/SessionFeed/SessionFeedPhotos.tsx:108 | View.style | `{ aspectRatio: shape, backgroundColor: theme.skeletonBase, }` | `getShape()` | `backgroundColor: theme.skeletonBase` |
| src/components/SessionFeed/SessionFeedPhotos.tsx:134 | PressableWithoutFeedback.style | `{width}` | `width` |  |
| src/components/SessionFeed/SessionPhotoDots.tsx:88 | View.style | `{backgroundColor: isCurrent ? theme.white : otherColor}` | `isCurrent` |  |
| src/components/SessionInvitesCard.tsx:190 | View.style | `{ marginLeft: index === 0 ? 0 : -STACKED_AVATAR_OVERLAP, zIndex: photoUrls.length - index, borderRadius: (variables.avatarSizeNormal + 2 * STACKED_AVATAR_BORDER) / 2, borderWidth: STACKED_AVATAR_BORDER, borderColor: theme.cardSoftBG, backgroundColor: theme.buttonDefaultBG, overflow: 'hidden', }` | `index` | `borderRadius: (variables.avatarSizeNormal + 2 * STACKED_AVATAR_BORDER) / 2`, `borderWidth: STACKED_AVATAR_BORDER`, `borderColor: theme.cardSoftBG`, `backgroundColor: theme.buttonDefaultBG`, `overflow: 'hidden'` |
| src/components/SessionNumberBlock.tsx:129 | Text.style | `{color: supportingColor}` | `isOnPhoto` |  |
| src/components/SessionNumberBlock.tsx:201 | Text.style | `{color: supportingColor}` | `isOnPhoto` |  |
| src/components/SessionPhotoGallery/index.tsx:172 | View.style | `{ width: '${percent}%', height: PROGRESS_HEIGHT, backgroundColor: theme.success, }` | `upload` | `height: PROGRESS_HEIGHT`, `backgroundColor: theme.success` |
| src/components/SessionPhotoViewer/index.tsx:227 | View.style | `{marginTop: insets.top}` | `useSafeAreaInsets()` |  |
| src/components/SessionPhotoViewer/index.tsx:285 | View.style | `{paddingBottom: insets.bottom + NUMBER_BOTTOM_GAP}` | `useSafeAreaInsets()` |  |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:159 | View.style | `{width: stageSize.width, height: stageSize.height}` | `stageSize` |  |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:162 | Animated.View.style | `{width: fitted.width, height: fitted.height}` | `getFittedSize()` |  |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:751 | Animated.View.style | `{width: photoCount * stageSize.width}` | `photos` |  |
| src/components/SessionsCalendar/DayOverviewListView.tsx:144 | FlashList.contentContainerStyle | `{ ...styles.ph2, paddingBottom: Math.round(windowHeight * BOTTOM_SPACER_RATIO), }` | `useWindowDimensions()` |  |
| src/components/SessionsCalendar/SessionsCalendarView.tsx:251 | Animated.View.style | `{opacity: revertOpacity}` | `revertOpacity` |  |
| src/components/SessionsCalendar/SessionsCalendarWeekListView.tsx:291 | FlashList.contentContainerStyle | `{paddingBottom: Math.round(windowHeight * BOTTOM_SPACER_RATIO)}` | `useWindowDimensions()` |  |
| src/components/SharedSession/SessionMemberAvatar.tsx:69 | View.style | `{top, left}` | `place` |  |
| src/components/Skeleton/index.tsx:46 | View.style | `{width: resolvedWidth, height}` | `circle` |  |
| src/components/Social/FriendRequestsRow.tsx:108 | View.style | `{ marginLeft: index === 0 ? 0 : -STACKED_AVATAR_OVERLAP, zIndex: stackedIDs.length - index, borderColor: theme.cardSoftBG, backgroundColor: theme.buttonDefaultBG, }` | `index` | `borderColor: theme.cardSoftBG`, `backgroundColor: theme.buttonDefaultBG` |
| src/components/Social/UserOverview.tsx:192 | Text.style | `{color: statusColor}` | `getStatusLine()` |  |
| src/components/SplashScreenHider/index.native.tsx:161 | Animated.View.style | `{opacity}` | `new Animated.Value(1)` |  |
| src/components/SplashScreenHider/index.native.tsx:162 | Animated.View.style | `{transform: [{scale}]}` | `new Animated.Value(1)` |  |
| src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx:64 | PressableWithFeedback.style | `{ backgroundColor: isActive ? appColor : 'transparent', borderColor: isActive ? appColor : border, }` | `value` |  |
| src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:53 | PressableWithFeedback.style | `{ backgroundColor: selected ? appColor : 'transparent', borderColor: selected ? appColor : border, }` | `selected` |  |
| src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:61 | PressableWithFeedback.style | `{ backgroundColor: isSelected ? appColor : 'transparent', borderColor: isSelected ? appColor : border, }` | `preset` |  |
| src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx:47 | PressableWithFeedback.style | `{ backgroundColor: liveOnly ? appColor : 'transparent', borderColor: liveOnly ? appColor : border, }` | `useStatsContext()` |  |
| src/components/Statistics/StatsFilterToolbar/StatsRangeNavigator.tsx:61 | Animated.View.style | `{opacity: jumpOpacity}` | `jumpOpacity` |  |
| src/components/SwipeToRevealRow/index.tsx:260 | PressableWithFeedback.style | `{backgroundColor: action.backgroundColor}` | `action` |  |
| src/components/SwipeToRevealRow/index.tsx:270 | Text.style | `{color: action.color}` | `action` |  |
| src/components/Text.tsx:44 | RNText.style | `{ color: color ?? theme.text, fontSize, textAlign, ...FontUtils.fontFamily.platform[family], ...StyleSheet.flatten(style), }` | `color` |  |
| src/components/TextInput/BaseTextInput/index.native.tsx:294 | View.style | `{ scrollPaddingTop: typeof maxAutoGrowHeight === 'number' ? 2 * maxAutoGrowHeight : undefined, }` | `typeof maxAutoGrowHeight` |  |
| src/components/TextInput/BaseTextInput/index.native.tsx:399 | InputComponent.style | `{height, lineHeight: undefined}` | `height` | `lineHeight: undefined` |
| src/components/TextInput/BaseTextInput/index.tsx:285 | View.style | `{ scrollPaddingTop: typeof maxAutoGrowHeight === 'number' ? 2 * maxAutoGrowHeight : undefined, }` | `typeof maxAutoGrowHeight` |  |
| src/components/TextInput/BaseTextInput/index.tsx:418 | InputComponent.style | `{height, lineHeight}` | `height` |  |
| src/components/TextInput/index.tsx:52 | BaseTextInput.textInputContainerStyles | `{ '--active-label-translate-y': '${styleConst.ACTIVE_LABEL_TRANSLATE_Y}px', '--active-label-scale': '${styleConst.ACTIVE_LABEL_SCALE}', '--label-transition-duration': '${styleConst.LABEL_ANIMATION_DURATION}ms', }` | `styleConst` |  |
| src/components/TextInput/TextInputLabel/index.native.tsx:42 | Animated.Text.style | `{ left: '${-((1 - styleConst.ACTIVE_LABEL_SCALE) * 100) / 2}%', }` | `styleConst` |  |
| src/components/TopTabBar.tsx:58 | Text.style | `{color}` | `color` |  |
| src/hooks/useStyledSafeAreaInsets.ts:47 | {safeAreaPaddingBottomStyle} | `{paddingBottom}` | `useSafeAreaInsets()` |  |
| src/libs/Navigation/AppNavigator/createModalCardStyleInterpolator.ts:31 | {cardStyle} | `{ opacity: progress, }` | `progress` |  |
| src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:109 | {cardStyle} | `{ ...StyleUtils.getNavigationModalCardStyle(), width: isSmallScreenWidth ? '100%' : '200%', right: 0, }` | `isSmallScreenWidth` | `right: 0` |
| src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:188 | {cardStyle} | `{ ...StyleUtils.getNavigationModalCardStyle(), marginLeft: isSmallScreenWidth ? 0 : -variables.sideBarWidth, }` | `isSmallScreenWidth` |  |
| src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:202 | {cardStyle} | `{ ...StyleUtils.getNavigationModalCardStyle(), paddingRight: isSmallScreenWidth ? 0 : variables.sideBarWidth, }` | `isSmallScreenWidth` |  |
| src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:213 | {cardStyle} | `{ ...StyleUtils.getNavigationModalCardStyle(), width: isSmallScreenWidth ? '100%' : variables.sideBarWidth, marginLeft: isSmallScreenWidth ? 0 : -variables.sideBarWidth, ...(isSmallScreenWidth ? {} : themeStyles.borderRight), }` | `isSmallScreenWidth` |  |
| src/libs/Navigation/AppNavigator/ModalStackNavigators/sessionsCalendarTransition.ts:16 | {cardStyle} | `{ opacity: progress, transform: [ { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1], }), }, ], }` | `current` |  |
| src/libs/shims/LinearGradientWeb.tsx:37 | View.style | `{backgroundColor: colors[0]}` | `colors` |  |
| src/libs/shims/LinearGradientWeb.tsx:45 | View.style | `{backgroundImage: 'linear-gradient(to bottom, ${stops.join(', ')})'}` | `colors` |  |
| src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:98 | View.style | `{width, height, backgroundColor: theme.skeletonBase}` | `width` | `backgroundColor: theme.skeletonBase` |
| src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:124 | PressableWithoutFeedback.style | `{width, height}` | `width` |  |
| src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:181 | PressableWithFeedback.style | `{ top: buttonTop, left: BACK_LEFT, width: BACK_SIZE, height: BACK_SIZE, borderRadius: BACK_SIZE / 2, }` | `useSafeAreaInsets()` | `left: BACK_LEFT`, `width: BACK_SIZE`, `height: BACK_SIZE`, `borderRadius: BACK_SIZE / 2` |
| src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:212 | PressableWithFeedback.style | `{ top: buttonTop + (BACK_SIZE - COUNT_HEIGHT) / 2, paddingHorizontal: COUNT_PADDING, right: COUNT_RIGHT, height: COUNT_HEIGHT, borderRadius: COUNT_HEIGHT / 2, }` | `useSafeAreaInsets()` | `paddingHorizontal: COUNT_PADDING`, `right: COUNT_RIGHT`, `height: COUNT_HEIGHT`, `borderRadius: COUNT_HEIGHT / 2` |
| src/screens/SharedSession/SessionInviteScreen.tsx:278 | View.style | `{width: qrSize, height: qrSize}` | `useWindowDimensions()` |  |
| src/screens/Social/AddFriends/InviteCodeView.tsx:219 | View.style | `{width: qrSize, height: qrSize}` | `useWindowDimensions()` |  |
| src/screens/Statistics/StatisticsScreenSkeleton.tsx:83 | Text.style | `{color: idx === 0 ? theme.text : theme.textSupporting}` | `idx` |  |
| src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:195 | PressableWithoutFeedback.style | `{width: size, height: size}` | `size` |  |
| src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:196 | Canvas.style | `{width: size, height: size}` | `size` |  |
| src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:238 | View.style | `{ position: 'absolute', left: 0, top: 0, width: size, height: size, }` | `size` | `position: 'absolute'`, `left: 0`, `top: 0` |
| src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:278 | View.style | `{ width: 10, height: 10, borderRadius: 5, backgroundColor: DRINK_KEY_COLORS[selected.key], }` | `selectedIdx` | `width: 10`, `height: 10`, `borderRadius: 5` |
| src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:65 | View.style | `{ width: 10, height: 10, borderRadius: 5, backgroundColor: DRINK_KEY_COLORS[key], }` | `key` | `width: 10`, `height: 10`, `borderRadius: 5` |
| src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:142 | View.style | `{ width: widthPercent, paddingHorizontal: 4, paddingVertical: 4, }` | `useResponsiveLayout()` | `paddingHorizontal: 4`, `paddingVertical: 4` |
| src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:190 | View.style | `{ width: widthPercent, paddingHorizontal: 4, paddingVertical: 4, }` | `useResponsiveLayout()` | `paddingHorizontal: 4`, `paddingVertical: 4` |

### Styles that components write out more than once

| Times | Value in the dark theme on web | Places |
| --- | --- | --- |
| 10 | `{"flex":1}` | src/App.tsx:34, src/components/DateSelectorModal/Calendar.tsx:51, src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:75, src/components/Statistics/StatsFilterToolbar/index.tsx:27, src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:40, src/screens/Social/AddFriends/InviteCodeView.tsx:106, src/screens/Statistics/StatisticsTabs.tsx:107, src/screens/Statistics/StatisticsTabs.tsx:110, src/screens/Statistics/tabs/PatternsTab.tsx:34, src/screens/Statistics/tabs/PatternsTab.tsx:45 |
| 7 | `{"backgroundColor":"#F5C400"}` | src/components/CountBadge.tsx:39, src/components/DateSelectorModal/Calendar.tsx:249, src/components/SafeArea/index.ios.tsx:23, src/components/TopTabBar.tsx:94, src/screens/Social/AddFriends/InviteCodeView.tsx:116, src/screens/Social/SocialScreen.tsx:54, src/screens/Statistics/StatisticsScreenSkeleton.tsx:91 |
| 7 | `{"backgroundColor":"#0D1117"}` | src/components/ProfileImage.tsx:88, src/components/SessionsCalendar/SessionsCalendarCompactSkeleton.tsx:49, src/components/SessionsCalendar/SessionsCalendarSkeleton.tsx:34, src/libs/Navigation/AppNavigator/Navigators/BottomTabNavigator.tsx:52, src/screens/DayOverview/DayOverviewSkeleton.tsx:18, src/screens/ErrorScreen/NotFoundScreen.tsx:25, src/screens/Statistics/StatisticsTabs.tsx:202 |
| 5 | `{"backgroundColor":"#11161D","borderRadius":12}` | src/components/Info/HomeBanner.tsx:57, src/components/Items/MonthlyOverviewCard.tsx:193, src/components/LiveSessionCard.tsx:97, src/components/SessionInvitesCard.tsx:350, src/components/TipJarPromptCard.tsx:111 |
| 4 | `{"marginHorizontal":-4}` | src/components/Charts/ChartSkeleton/KpiRowSkeleton.tsx:46, src/components/Charts/KpiCard/KpiCardGroup.tsx:28, src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:137, src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:178 |
| 4 | `{"columnGap":6}` | src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:36, src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:51, src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:67, src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:63 |
| 4 | `{"backgroundColor":"#FF4949","borderRadius":4,"height":8,"width":8}` | src/components/Info/HomeBanner.tsx:65, src/components/LiveSessionCard.tsx:117, src/components/SessionFeed/SessionFeedWho.tsx:58, src/screens/DrinkingSession/FriendSessionSummary/SessionOwnerRow.tsx:60 |
| 4 | `{"color":"#FF4949"}` | src/components/Info/HomeBanner.tsx:80, src/components/LiveSessionCard.tsx:129, src/components/LiveSessionCard.tsx:163, src/screens/Social/AddFriendScreen.tsx:250 |
| 4 | `{"position":"absolute"}` | src/components/LinkAnimation.tsx:224, src/components/LinkAnimation.tsx:238, src/components/LinkAnimation.tsx:252, src/components/QRCodePanel.tsx:20 |
| 4 | `{"color":"#FFFFFF"}` | src/components/SessionFeed/SessionFeedPhotos.tsx:167, src/components/SessionNumberBlock.tsx:155, src/components/SessionPhotoViewer/index.tsx:248, src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:226 |
| 4 | `{"backgroundColor":"#0D1117","borderBottomColor":"#3D444D"}` | src/components/Statistics/StatsFilterToolbar/index.tsx:91, src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:72, src/components/TopTabBar.tsx:90, src/screens/Statistics/StatisticsScreenSkeleton.tsx:73 |
| 4 | `{"marginBottom":0}` | src/screens/HomeScreen.tsx:415, src/screens/Settings/SettingsScreen.tsx:321, src/screens/Social/SocialScreen.tsx:121, src/screens/Statistics/StatisticsScreen.tsx:74 |
| 4 | `{"maxWidth":420}` | src/screens/SharedSession/JoinSessionCodeScreen.tsx:25, src/screens/SharedSession/SessionInviteScreen.tsx:63, src/screens/Social/AddFriends/InviteCodeView.tsx:56, src/screens/Social/AddFriendScreen.tsx:45 |
| 3 | `{"backgroundColor":"#E1E7EDAA","height":2,"width":4}` | src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:71, src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:74, src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:77 |
| 3 | `{"zIndex":1}` | src/components/Modal/BaseModal.tsx:273, src/components/Modal/ReanimatedModal/Container/index.web.tsx:83, src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:72 |
| 3 | `{"color":"#9198A1"}` | src/components/SessionFeed/SessionFeedCaption.tsx:36, src/components/SharedSession/JoinSessionEntry.tsx:57, src/components/Social/FriendListSectionHeader.tsx:51 |
| 3 | `{"backgroundColor":"#11161D","borderRadius":10,"height":104,"width":104}` | src/components/SessionPhotoGallery/index.tsx:107, src/components/SessionPhotoGallery/index.tsx:314, src/components/SessionPhotoGallery/index.tsx:441 |
| 3 | `{"paddingBottom":0}` | src/screens/Settings/SettingsScreen.tsx:310, src/screens/Social/SocialScreen.tsx:118, src/screens/Statistics/StatisticsTabs.tsx:195 |
| 3 | `{"alignItems":"center","borderRadius":16,"borderWidth":1,"justifyContent":"center","paddingHorizontal":12,"paddingVertical":6}` | src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx:11, src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:22, src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx:10 |
| 2 | `{"columnGap":14,"rowGap":6}` | src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:34, src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:49 |
| 2 | `{"boxShadow":"none","flex":1}` | src/components/Modals/AccountSuspendedModal.tsx:55, src/components/VerifyEmailModal.tsx:411 |
| 2 | `{"overflow":"hidden"}` | src/components/ProfileImage.tsx:62, src/libs/Navigation/AppNavigator/createModalCardStyleInterpolator.ts:57 |
| 2 | `{"height":104,"width":104}` | src/components/SessionPhotoGallery/index.tsx:125, src/components/SessionPhotoGallery/index.tsx:451 |
| 2 | `{"maxHeight":560,"minHeight":240}` | src/components/SessionsCalendar/DayDrillDownSheet.tsx:108, src/screens/Statistics/StatsDrillDownSheet.tsx:142 |
| 2 | `{"height":108,"width":108}` | src/components/SplashScreenHider/index.native.tsx:174, src/components/SplashScreenHider/index.native.tsx:185 |
| 2 | `{"marginTop":10}` | src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:169, src/screens/DrinkingSession/FriendSessionSummary/index.tsx:205 |
| 2 | `{"gap":12}` | src/screens/DrinkingSession/FriendSessionSummary/SessionOwnerRow.tsx:43, src/components/Social/InviteAppDownloadButtons/index.tsx:29 |
| 2 | `{"paddingBottom":16}` | src/screens/HomeScreen.tsx:395, src/screens/HomeScreen.tsx:408 |
| 2 | `{"backgroundColor":"#151B23","borderColor":"#3D444D"}` | src/screens/SharedSession/SessionInviteScreen.tsx:372, src/screens/Social/AddFriends/InviteCodeView.tsx:279 |
| 2 | `{"paddingHorizontal":16}` | src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:251, src/components/SessionPhotoViewer/index.tsx:62 |
| 2 | `{"borderBottomWidth":1,"paddingHorizontal":16,"paddingVertical":8,"rowGap":8}` | src/components/Statistics/StatsFilterToolbar/index.tsx:15, src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:17 |
| 2 | `{"fontSize":14,"fontWeight":"600","textAlign":"center"}` | src/components/TopTabBar.tsx:38, src/screens/Statistics/StatisticsScreenSkeleton.tsx:38 |
| 2 | `{"opacity":0}` | src/screens/DayOverview/DayOverviewScreen.tsx:44, src/screens/SessionsCalendar/SessionsCalendarScreen.tsx:33 |

`useAnimatedStyle` calls, not looked into: src/components/DrinkingSessionWindow/DrinkWheel.tsx:117, src/components/DrinkingSessionWindow/SwipeToRemoveRow.tsx:145, src/components/DrinkingSessionWindow/SwipeToRemoveRow.tsx:151, src/components/DrinkingSessionWindow/SwipeToRemoveRow.tsx:154, src/components/FloatingActionButton.tsx:90, src/components/FloatingActionButton.tsx:97, src/components/FloatingActionButton.tsx:103, src/components/FloatingActionButton.tsx:114, src/components/FloatingActionButton.tsx:119, src/components/FloatingActionButton.tsx:125, src/components/Modal/ReanimatedModal/Backdrop/index.tsx:52, src/components/Modal/ReanimatedModal/Container/index.tsx:71, src/components/Modal/ReanimatedModal/Container/index.web.tsx:55, src/components/OpacityView.tsx:50, src/components/SessionFeed/NewSessionsButton.tsx:53, src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:141, src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:689, src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:692, src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:700, src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:703, src/components/SwipeToRevealRow/index.tsx:229, src/components/SwipeToRevealRow/index.tsx:232.

## g. Raw colours outside `theme/colors.ts`

By kind: hex 41, transparent 21, rgb 16, alpha suffix 11, name 7.

| Place | Kind | Text | Given to | Same value | Note |
| --- | --- | --- | --- | --- | --- |
| src/components/Charts/BaseChart/useChartTheme.ts:28 | alpha suffix | `'${appColor}33'` | `bandFill` |  |  |
| src/components/Charts/BaseChart/useChartTheme.ts:31 | alpha suffix | `'${appColor}55'` | `barFill` |  |  |
| src/components/Charts/BaseChart/useChartTheme.ts:38 | alpha suffix | `'${textSupporting}AA'` | `comparisonStroke` |  |  |
| src/components/Charts/BaseChart/useChartTheme.ts:41 | alpha suffix | `'${warning}55'` | `intensityRamp` |  |  |
| src/components/Charts/BaseChart/useChartTheme.ts:42 | alpha suffix | `'${warning}AA'` | `intensityRamp` |  |  |
| src/components/ColorPicker/SaturationValuePanel.tsx:89 | hex | `#FFFFFF` | `stopColor` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` |  |
| src/components/ColorPicker/SaturationValuePanel.tsx:90 | hex | `#FFFFFF` | `stopColor` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` |  |
| src/components/ColorPicker/SaturationValuePanel.tsx:98 | hex | `#000000` | `stopColor` | `colors.black`, `theme.shadow` |  |
| src/components/ColorPicker/SaturationValuePanel.tsx:99 | hex | `#000000` | `stopColor` | `colors.black`, `theme.shadow` |  |
| src/components/CustomStatusBarAndBackground/updateStatusBarAppearance/index.android.ts:8 | transparent | `transparent` | `StatusBar.setBackgroundColor()` | `colors.transparent`, `theme.transparent` |  |
| src/components/DateSelectorModal/Calendar.tsx:362 | transparent | `transparent` | `bgColor` | `colors.transparent`, `theme.transparent` |  |
| src/components/KirokuLogo/LogoBadge.tsx:34 | name | `white` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:17 | hex | `#007AFF` | `color` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:18 | hex | `#FF9500` | `color` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:19 | hex | `#AF52DE` | `color` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:41 | hex | `#B0A488` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:46 | hex | `#B0A488` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:51 | hex | `#B0A488` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:56 | hex | `#B0A488` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:61 | hex | `#B0A488` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:66 | hex | `#F5C400` | `fill` | `colors.yellowStrong`, `theme.splashBG`, `theme.appColor`, `theme.iconMenu`, `theme.iconSuccessFill`, `theme.success` | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:71 | hex | `#D9AD00` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:76 | hex | `#D9AD00` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:81 | hex | `#E8C9A0` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:86 | hex | `#3A3A3A` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:91 | hex | `#FFFFFF` | `fill` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:96 | hex | `#FFFFFF` | `fill` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:101 | hex | `#FFFFFF` | `fill` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:106 | hex | `#FFFFFF` | `fill` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:111 | hex | `#1A1A1A` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:116 | hex | `#1A1A1A` | `fill` |  | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:121 | hex | `#FFFFFF` | `fill` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:126 | hex | `#FFFFFF` | `fill` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` | logo artwork, keep |
| src/components/KirokuLogo/logoShapes.ts:131 | hex | `#1A1A1A` | `fill` |  | logo artwork, keep |
| src/components/Modal/ReanimatedModal/index.tsx:36 | name | `black` | `backdropColor` |  |  |
| src/components/Popups/NumericSlider.tsx:53 | hex | `#000000` | `tintColor` | `colors.black`, `theme.shadow` |  |
| src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx:65 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:54 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:62 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx:48 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/components/TextInput/BaseTextInput/index.native.tsx:391 | transparent | `transparent` | `underlineColorAndroid` | `colors.transparent`, `theme.transparent` |  |
| src/components/TextInput/BaseTextInput/index.tsx:408 | transparent | `transparent` | `underlineColorAndroid` | `colors.transparent`, `theme.transparent` |  |
| src/components/TransparentOverlay/TransparentOverlay.tsx:36 | rgb | `rgba(0, 0, 0, 0.005)` | `backgroundColor` |  |  |
| src/languages/cs_cz.ts:758 | hex | `#1A2B3C` | `invalid` |  | example in a text, keep |
| src/languages/en.ts:744 | hex | `#1A2B3C` | `invalid` |  | example in a text, keep |
| src/libs/DataHandling.ts:362 | name | `green` | `UNITS_SCALE_COLORS` |  | names of palette steps |
| src/libs/DataHandling.ts:362 | name | `yellow` | `UNITS_SCALE_COLORS` |  | names of palette steps |
| src/libs/DataHandling.ts:362 | name | `orange` | `UNITS_SCALE_COLORS` |  | names of palette steps |
| src/libs/DataHandling.ts:362 | name | `red` | `UNITS_SCALE_COLORS` |  | names of palette steps |
| src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:131 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:171 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/libs/SessionColorPalettes.ts:18 | hex | `#008000` | `green` |  | saved palette data, keep |
| src/libs/SessionColorPalettes.ts:19 | hex | `#FFFF00` | `yellow` |  | saved palette data, keep |
| src/libs/SessionColorPalettes.ts:20 | hex | `#FFA500` | `orange` |  | saved palette data, keep |
| src/libs/SessionColorPalettes.ts:21 | hex | `#FF0000` | `red` |  | saved palette data, keep |
| src/libs/SessionColorPalettes.ts:22 | hex | `#000000` | `black` | `colors.black`, `theme.shadow` | saved palette data, keep |
| src/screens/Settings/Preferences/PaletteWeekPreview.tsx:43 | alpha suffix | `'${theme.appColor}1F'` | `accentTint` |  |  |
| src/screens/SignUp/InitialScreen.tsx:133 | alpha suffix | `'${theme.success}00'` | `colors` |  |  |
| src/screens/SignUp/InitialScreen.tsx:133 | alpha suffix | `'${theme.success}0A'` | `colors` |  |  |
| src/styles/index.ts:91 | rgb | `rgba(31, 35, 41, 0.14)` | `FLOATING_ACTION_BUTTON_RIM` |  |  |
| src/styles/index.ts:198 | hex | `#FFFFFF` | `borderColor` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` |  |
| src/styles/index.ts:199 | hex | `#000000` | `shadowColor` | `colors.black`, `theme.shadow` |  |
| src/styles/index.ts:295 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/index.ts:641 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/index.ts:650 | name | `black` | `backgroundColor` |  |  |
| src/styles/index.ts:774 | rgb | `rgba(0, 0, 0, 0.2)` | `boxShadow` |  |  |
| src/styles/index.ts:774 | rgb | `rgba(0, 0, 0, 0.24)` | `boxShadow` |  |  |
| src/styles/index.ts:873 | rgb | `rgba(0, 0, 0, 0.2)` | `boxShadow` |  |  |
| src/styles/index.ts:1371 | rgb | `rgba(0, 0, 0, 0.16)` | `boxShadow` |  |  |
| src/styles/index.ts:1488 | rgb | `rgba(0, 0, 0, 0.12)` | `boxShadow` |  |  |
| src/styles/index.ts:2116 | rgb | `rgba(0, 0, 0, 0.45)` | `boxShadow` |  |  |
| src/styles/index.ts:2180 | rgb | `rgba(0, 0, 0, 0.45)` | `boxShadow` |  |  |
| src/styles/index.ts:2676 | transparent | `transparent` | `borderColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/index.ts:2685 | transparent | `transparent` | `borderColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/index.ts:2694 | transparent | `transparent` | `borderColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/index.ts:2807 | hex | `#000000` | `backgroundColor` | `colors.black`, `theme.shadow` |  |
| src/styles/index.ts:2811 | hex | `#FFFFFF` | `color` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` |  |
| src/styles/index.ts:2815 | hex | `#FFFFFF` | `backgroundColor` | `colors.white`, `colors.brandIconBg`, `colors.productLight100`, `theme.white` |  |
| src/styles/index.ts:2817 | hex | `#DADCE0` | `borderColor` |  |  |
| src/styles/index.ts:2821 | hex | `#1F1F1F` | `color` |  |  |
| src/styles/index.ts:3120 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/theme/themes/dark.ts:12 | alpha suffix | `'${colors.yellowStrong}33'` | `calendarRangeBG` |  |  |
| src/styles/theme/themes/light.ts:12 | alpha suffix | `'${colors.yellowStrong}38'` | `calendarRangeBG` |  |  |
| src/styles/utils/generators/ModalStyleUtils.ts:110 | rgb | `rgba(0, 0, 0, 0.1)` | `boxShadow` |  |  |
| src/styles/utils/generators/ModalStyleUtils.ts:137 | rgb | `rgba(0, 0, 0, 0.1)` | `boxShadow` |  |  |
| src/styles/utils/generators/ModalStyleUtils.ts:166 | rgb | `rgba(0, 0, 0, 0.1)` | `boxShadow` |  |  |
| src/styles/utils/generators/ModalStyleUtils.ts:202 | rgb | `rgba(0, 0, 0, 0.1)` | `boxShadow` |  |  |
| src/styles/utils/index.ts:390 | rgb | `rgba(` | `getColorWithOpacity()` |  |  |
| src/styles/utils/index.ts:1072 | transparent | `transparent` | `borderColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/utils/index.ts:1075 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/utils/index.ts:1243 | rgb | `rgb(` | `getThemeBackgroundColor` |  |  |
| src/styles/utils/index.ts:1294 | alpha suffix | `'${color}1F'` | `backgroundColor` |  |  |
| src/styles/utils/index.ts:1294 | transparent | `transparent` | `backgroundColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/utils/index.ts:1306 | transparent | `transparent` | `borderColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/utils/index.ts:1309 | transparent | `transparent` | `borderColor` | `colors.transparent`, `theme.transparent` |  |
| src/styles/variables.ts:91 | rgb | `rgba(0, 0, 0, 0.06)` | `popoverMenuShadow` |  |  |

Direct imports of `@styles/theme/colors` outside `src/styles`: src/components/Charts/BaseChart/useChartTheme.ts:3, src/components/ConfirmContent.tsx:10, src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:21, src/Kiroku.tsx:42, src/libs/SessionColorPalettes.ts:2, src/libs/Statistics/drinkKeyMeta.ts:1.

## h. Raw typography

By property: fontSize 16, lineHeight 15, letterSpacing 11, fontWeight 10, fontFamily 1.

A scaled variable grows with the text size set on the phone, so it never equals a literal.

| Place | Property | Text | Variables with this number |
| --- | --- | --- | --- |
| src/components/Charts/KpiCard/KpiCard.tsx:168 | fontSize | `24` |  |
| src/components/Charts/KpiCard/KpiCard.tsx:168 | lineHeight | `28` | `lineHeightSizeh1` (line height, scaled, not exact) |
| src/components/CountBadge.tsx:20 | fontSize | `11` | `fontSizeSmall` (font size, scaled, not exact) |
| src/components/CountBadge.tsx:21 | fontWeight | `'700'` |  |
| src/components/DateSelectorModal/index.tsx:20 | fontWeight | `'600'` |  |
| src/components/DateSelectorModal/index.tsx:64 | fontSize | `17` | `fontSizeLarge` (font size, scaled, not exact) |
| src/components/EnvironmentBadge.tsx:36 | fontWeight | `'700'` |  |
| src/components/Items/MonthlyOverviewCard.tsx:94 | fontSize | `24` |  |
| src/components/Items/MonthlyOverviewCard.tsx:94 | lineHeight | `28` | `lineHeightSizeh1` (line height, scaled, not exact) |
| src/components/KirokuLogo/LogoBadge.tsx:35 | fontFamily | `'Arial,Helvetica,sans-serif'` |  |
| src/components/KirokuLogo/LogoBadge.tsx:36 | fontWeight | `'bold'` |  |
| src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx:69 | fontSize | `13` | `fontSizeLabel` (font size, scaled, not exact) |
| src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:58 | fontSize | `13` | `fontSizeLabel` (font size, scaled, not exact) |
| src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:66 | fontSize | `13` | `fontSizeLabel` (font size, scaled, not exact) |
| src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx:52 | fontSize | `13` | `fontSizeLabel` (font size, scaled, not exact) |
| src/components/TopTabBar.tsx:39 | fontSize | `14` |  |
| src/components/TopTabBar.tsx:40 | fontWeight | `'600'` |  |
| src/screens/SharedSession/JoinSessionCodeScreen.tsx:30 | fontSize | `24` |  |
| src/screens/SharedSession/JoinSessionCodeScreen.tsx:31 | letterSpacing | `4` |  |
| src/screens/Statistics/StatisticsScreenSkeleton.tsx:39 | fontSize | `14` |  |
| src/screens/Statistics/StatisticsScreenSkeleton.tsx:40 | fontWeight | `'600'` |  |
| src/styles/index.ts:127 | fontWeight | `'700'` |  |
| src/styles/index.ts:382 | lineHeight | `14` | `lineHeightSmall` (line height, scaled, not exact) |
| src/styles/index.ts:962 | fontSize | `7` |  |
| src/styles/index.ts:1640 | lineHeight | `44` |  |
| src/styles/index.ts:1641 | letterSpacing | `6` |  |
| src/styles/index.ts:1758 | fontSize | `21` |  |
| src/styles/index.ts:1759 | lineHeight | `26` |  |
| src/styles/index.ts:1798 | lineHeight | `14` | `lineHeightSmall` (line height, scaled, not exact) |
| src/styles/index.ts:1799 | letterSpacing | `0.8` |  |
| src/styles/index.ts:1856 | lineHeight | `14` | `lineHeightSmall` (line height, scaled, not exact) |
| src/styles/index.ts:1857 | letterSpacing | `0.8` |  |
| src/styles/index.ts:1892 | lineHeight | `16` | `lineHeightNormal` (line height, scaled, not exact) |
| src/styles/index.ts:1905 | lineHeight | `14` | `lineHeightSmall` (line height, scaled, not exact) |
| src/styles/index.ts:1935 | lineHeight | `14` | `lineHeightSmall` (line height, scaled, not exact) |
| src/styles/index.ts:1936 | letterSpacing | `0.8` |  |
| src/styles/index.ts:2012 | lineHeight | `17` |  |
| src/styles/index.ts:2378 | fontSize | `13` | `fontSizeLabel` (font size, scaled, not exact) |
| src/styles/index.ts:2380 | lineHeight | `16` | `lineHeightNormal` (line height, scaled, not exact) |
| src/styles/index.ts:2387 | fontSize | `13` | `fontSizeLabel` (font size, scaled, not exact) |
| src/styles/index.ts:2388 | lineHeight | `16` | `lineHeightNormal` (line height, scaled, not exact) |
| src/styles/index.ts:2528 | letterSpacing | `0.6` |  |
| src/styles/index.ts:2579 | letterSpacing | `0.6` |  |
| src/styles/index.ts:2596 | letterSpacing | `0.6` |  |
| src/styles/index.ts:2802 | fontSize | `17` | `fontSizeLarge` (font size, scaled, not exact) |
| src/styles/index.ts:2803 | fontWeight | `'600'` |  |
| src/styles/index.ts:2986 | lineHeight | `16` | `lineHeightNormal` (line height, scaled, not exact) |
| src/styles/index.ts:3433 | letterSpacing | `1.5` |  |
| src/styles/index.ts:3549 | letterSpacing | `0.4` |  |
| src/styles/utils/index.ts:1004 | letterSpacing | `0.6` |  |
| src/styles/utils/index.ts:1109 | fontWeight | `'600'` |  |
| src/styles/utils/index.ts:1110 | lineHeight | `10` |  |
| src/styles/utils/index.ts:1123 | fontWeight | `'700'` |  |

## i. Raw spacing, sizes, positions, radii and border widths

- index: spacing 211, position 113, size 108, radius 78, border width 56
- styleUtils: spacing 28, border width 10, position 6, radius 4, size 3
- components: spacing 112, size 62, position 49, radius 48, border width 14

### By value

| Value | index.ts | StyleUtils | Components | Properties | Helper classes | Variables |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 92 | 26 | 49 | right 27, left 25, top 24, bottom 19, borderWidth 14, marginLeft 8, paddingRight 7, paddingLeft 6, minWidth 5, borderRadius 5, width 3, margin 2, borderTopRightRadius 2, borderBottomRightRadius 2, marginTop 2, marginBottom 2, flexBasis 1, marginHorizontal 1, borderTopWidth 1, borderBottomWidth 1, borderLeftWidth 1, borderRightWidth 1, borderTopLeftRadius 1, borderBottomLeftRadius 1, outlineWidth 1, paddingVertical 1, minHeight 1, height 1, paddingTop 1, paddingBottom 1 | flexGrow0 (flexGrow), flexShrink0 (flexShrink), l0 (left), r0 (right), m0 (margin), mh0 (marginHorizontal), mr0 (marginRight), ml0 (marginLeft), mt0 (marginTop), mb0 (marginBottom), ph0 (paddingHorizontal), pr0 (paddingRight), pl0 (paddingLeft), pt0 (paddingTop), pb0 (paddingBottom) |  |
| 2 | 50 | 7 | 38 | borderRadius 45, borderWidth 13, height 10, top 5, marginTop 4, left 3, width 3, paddingVertical 2, gap 2, borderBottomWidth 2, columnGap 1, marginHorizontal 1, paddingTop 1, borderLeftWidth 1, borderRightWidth 1, padding 1 | flexGrow2 (flexGrow) |  |
| 12 | 41 | 1 | 30 | borderRadius 20, paddingHorizontal 10, gap 6, paddingVertical 5, right 4, marginRight 4, marginHorizontal 3, paddingTop 3, left 2, paddingBottom 2, marginTop 2, width 1, rowGap 1, padding 1, height 1, marginLeft 1, columnGap 1, marginBottom 1, paddingLeft 1, top 1, paddingRight 1, bottom 1 | br3 (borderRadius), mh3 (marginHorizontal), mr3 (marginRight), ml3 (marginLeft), mt3 (marginTop), mb3 (marginBottom), p3 (padding), pv3 (paddingVertical), ph3 (paddingHorizontal), pr3 (paddingRight), pl3 (paddingLeft), pt3 (paddingTop), pb3 (paddingBottom), gap3 (gap) | `avatarSizeSmallSubscript` (avatar size, unscaled), `iconSizeExtraSmall` (icon size, unscaled), `gutterWidth` (spacing, unscaled), `avatarChatSpacing` (spacing, unscaled) |
| 8 | 44 | 0 | 23 | paddingVertical 6, gap 6, paddingHorizontal 5, columnGap 5, marginTop 5, borderRadius 5, marginLeft 5, paddingBottom 5, height 4, rowGap 3, paddingRight 3, marginRight 3, marginBottom 3, width 2, top 2, paddingLeft 2, paddingTop 1, bottom 1, right 1 | br2 (borderRadius), mnw2 (minWidth), m2 (margin), mh2 (marginHorizontal), mv2 (marginVertical), mr2 (marginRight), ml2 (marginLeft), mt2 (marginTop), mb2 (marginBottom), p2 (padding), pv2 (paddingVertical), ph2 (paddingHorizontal), pr2 (paddingRight), pl2 (paddingLeft), pt2 (paddingTop), pb2 (paddingBottom), gap2 (gap) | `spacing2` (spacing, unscaled), `componentBorderRadius` (radius, unscaled), `componentBorderRadiusNormal` (radius, unscaled), `borderRadiusSmall` (radius, unscaled) |
| 1 | 33 | 5 | 16 | borderWidth 26, height 6, borderBottomWidth 6, borderTopWidth 5, width 2, top 2, marginHorizontal 1, maxHeight 1, borderRightWidth 1, paddingBottom 1, right 1, padding 1, margin 1 | flex1 (flex), flexGrow1 (flexGrow), flexShrink1 (flexShrink) | `checkboxLabelHoverOpacity` (opacity, unscaled), `borderTopWidth` (component size, unscaled), `hoverDimValue` (opacity, unscaled) |
| 16 | 29 | 0 | 24 | paddingHorizontal 17, borderRadius 9, height 4, paddingLeft 4, width 3, padding 3, marginTop 2, paddingTop 2, paddingRight 2, paddingVertical 2, gap 1, marginHorizontal 1, maxHeight 1, paddingBottom 1, right 1 | m4 (margin), mh4 (marginHorizontal), mv4 (marginVertical), mt4 (marginTop), mb4 (marginBottom), p4 (padding), pv4 (paddingVertical), ph4 (paddingHorizontal), pr4 (paddingRight), pl4 (paddingLeft), pt4 (paddingTop), pb4 (paddingBottom), gap4 (gap) | `componentBorderRadiusLarge` (radius, unscaled), `avatarSizeMidSubscript` (avatar size, unscaled), `avatarSizeMentionIcon` (avatar size, unscaled), `fontSizeMedium` (font size, scaled, not exact), `iconSizeSmall` (icon size, unscaled), `lineHeightNormal` (line height, scaled, not exact), `INACTIVE_LABEL_TRANSLATE_Y` (other, scaled, not exact), `sectionMargin` (spacing, unscaled) |
| 6 | 25 | 3 | 17 | columnGap 6, paddingVertical 6, gap 6, rowGap 4, paddingRight 4, paddingBottom 3, marginLeft 3, marginTop 3, paddingLeft 2, borderRadius 1, height 1, paddingTop 1, maxHeight 1, paddingHorizontal 1, marginBottom 1, marginVertical 1, left 1 | mt1Half (marginTop) | `componentBorderRadiusMedium` (radius, unscaled) |
| 20 | 35 | 4 | 6 | paddingHorizontal 14, right 6, marginBottom 4, left 3, paddingBottom 2, bottom 2, paddingTop 2, width 2, height 2, marginTop 2, marginHorizontal 1, top 1, padding 1, paddingLeft 1, paddingRight 1, borderRadius 1 | m5 (margin), mh5 (marginHorizontal), mr5 (marginRight), mt5 (marginTop), mb5 (marginBottom), p5 (padding), ph5 (paddingHorizontal), pr5 (paddingRight), pl5 (paddingLeft), pt5 (paddingTop), pb5 (paddingBottom), minHeight5 (minHeight) | `componentBorderRadiusCard` (radius, unscaled), `avatarSizeSubscript` (avatar size, unscaled), `fontSizeNormalHeight` (line height, scaled, not exact), `fontSizeSignInHeroBody` (font size, unscaled), `iconSizeNormal` (icon size, unscaled), `lineHeightXLarge` (line height, scaled, not exact), `alternateTextHeight` (component size, scaled, not exact), `sessionColorMarkerSize` (component size, unscaled), `successIndicatorSize` (component size, unscaled) |
| 4 | 23 | 2 | 17 | paddingHorizontal 7, paddingVertical 5, width 4, marginBottom 4, borderRadius 3, marginRight 3, gap 3, left 2, paddingBottom 1, marginVertical 1, paddingLeft 1, paddingRight 1, rowGap 1, padding 1, paddingTop 1, height 1, marginLeft 1, top 1, borderLeftWidth 1 | mh1 (marginHorizontal), mr1 (marginRight), ml1 (marginLeft), mt1 (marginTop), mb1 (marginBottom), p1 (padding), pv1 (paddingVertical), ph1 (paddingHorizontal), pr1 (paddingRight), pl1 (paddingLeft), pt1 (paddingTop), pb1 (paddingBottom), gap1 (gap) | `componentBorderRadiusSmall` (radius, unscaled), `iconSizeXXXSmall` (icon size, unscaled) |
| 10 | 23 | 0 | 9 | gap 6, borderRadius 6, height 5, width 3, paddingVertical 2, paddingRight 2, paddingHorizontal 2, marginTop 1, right 1, padding 1, paddingTop 1, top 1, paddingLeft 1 |  | `sessionsCalendarTileRadius` (radius, unscaled), `sessionsCalendarDayLabelFontSize` (font size, unscaled) |
| 14 | 11 | 0 | 7 | borderRadius 8, paddingHorizontal 3, gap 3, columnGap 2, paddingRight 1, paddingBottom 1 |  | `lineHeightSmall` (line height, scaled, not exact), `floatingActionButtonLiveDotSize` (component size, unscaled) |
| 44 | 14 | 0 | 3 | height 6, minHeight 5, width 4, minWidth 1, paddingRight 1 |  | `sessionsCalendarDaySize` (component size, unscaled), `sessionSummaryUnitsFontSize` (font size, unscaled), `sessionDrinksInputWindowSize` (component size, unscaled) |
| 24 | 12 | 0 | 4 | width 4, height 4, paddingBottom 2, borderRadius 2, left 1, paddingHorizontal 1, paddingTop 1, minHeight 1 | mt6 (marginTop), mb6 (marginBottom) | `componentBorderRadiusXLarge` (radius, unscaled), `componentBorderRadiusRounded` (radius, unscaled), `avatarSizeSmaller` (avatar size, unscaled), `iconSizeLarge` (icon size, unscaled), `iconBottomBar` (icon size, unscaled), `lineHeightSizeh2` (line height, scaled, not exact) |
| 3 | 13 | 0 | 2 | gap 5, borderRadius 3, borderWidth 3, height 1, width 1, marginTop 1, right 1 |  |  |
| -4 | 6 | 0 | 4 | marginHorizontal 4, bottom 3, right 2, top 1 |  |  |
| 48 | 7 | 0 | 3 | height 4, width 3, minHeight 3 |  | `componentSizeMedium` (component size, unscaled), `appModalAppIconSize` (icon size, unscaled), `iconHeader` (icon size, unscaled), `sessionSummaryUnitsLineHeight` (line height, unscaled) |
| 40 | 7 | 1 | 0 | width 3, top 1, height 1, paddingLeft 1, paddingRight 1, paddingBottom 1 | pt10 (paddingTop) | `componentSizeNormal` (component size, unscaled), `avatarSizeHeader` (avatar size, unscaled), `avatarSizeNormal` (avatar size, unscaled), `iconSizeExtraLarge` (icon size, unscaled), `numericSliderHeight` (component size, unscaled) |
| 22 | 8 | 0 | 0 | height 2, borderRadius 2, width 2, paddingRight 2 |  | `fontSizeXLarge` (font size, unscaled) |
| 18 | 5 | 0 | 2 | borderRadius 3, height 2, minWidth 1, paddingVertical 1 |  | `iconSizeMedium` (icon size, unscaled), `lineHeightLarge` (line height, scaled, not exact), `formErrorLineHeight` (line height, scaled, not exact) |
| 52 | 6 | 0 | 0 | borderRadius 2, paddingTop 1, paddingRight 1, height 1, width 1 |  | `componentSizeLarge` (component size, unscaled), `avatarSizeMedium` (avatar size, unscaled), `inputHeight` (component size, scaled, not exact), `sessionDrinkRowHeight` (component size, unscaled) |
| 420 | 0 | 0 | 5 | maxWidth 5 |  |  |
| 5 | 2 | 0 | 3 | borderRadius 3, gap 1, top 1 |  |  |
| 7 | 3 | 2 | 0 | marginTop 2, paddingHorizontal 1, paddingBottom 1, marginBottom 1 |  |  |
| 28 | 5 | 0 | 0 | height 2, paddingTop 2, width 1 |  | `componentSizeSmall` (component size, scaled, not exact), `avatarSizeSmall` (avatar size, unscaled), `fontSizeXXLarge` (font size, unscaled), `iconSizeXLarge` (icon size, unscaled), `lineHeightSizeh1` (line height, scaled, not exact) |
| 23 | 5 | 0 | 0 | paddingTop 4, height 1 |  |  |
| 56 | 2 | 0 | 2 | minHeight 2, paddingLeft 1, height 1 |  | `floatingActionButtonSize` (component size, unscaled) |
| 36 | 2 | 0 | 2 | height 2, minHeight 1, minWidth 1 |  | `fontSizeHero` (font size, unscaled) |
| -2 | 4 | 0 | 0 | marginLeft 2, left 1, right 1 |  |  |
| -8 | 4 | 0 | 0 | marginLeft 2, bottom 1, left 1 |  |  |
| -1 | 4 | 0 | 0 | top 1, left 1, right 1, bottom 1 |  |  |
| 96 | 1 | 0 | 2 | minHeight 1, minWidth 1, paddingBottom 1 |  |  |
| 72 | 1 | 0 | 2 | minWidth 1, minHeight 1, width 1 |  | `bottomTabHeight` (component size, unscaled), `contentHeaderHeight` (component size, scaled, not exact) |
| 32 | 1 | 0 | 2 | height 2, paddingBottom 1 | mt8 (marginTop), mb8 (marginBottom), p8 (padding), ph8 (paddingHorizontal), pb8 (paddingBottom) | `periodHeaderNavButtonSize` (component size, unscaled), `avatarSizeSmallNormal` (avatar size, unscaled), `fontSizeXXXLarge` (font size, unscaled), `optionsListSectionHeaderHeight` (component size, scaled, not exact), `lineHeightXXXLarge` (line height, scaled, not exact), `lineHeightSignInHeroXSmall` (line height, scaled, not exact) |
| 30 | 3 | 0 | 0 | height 2, width 1 |  |  |
| 64 | 3 | 0 | 0 | maxHeight 2, minHeight 1 |  | `optionRowHeight` (component size, unscaled), `signInLogoHeightSmallScreen` (component size, unscaled) |
| 1.5 | 3 | 0 | 0 | borderWidth 2, minHeight 1 |  |  |
| 34 | 1 | 0 | 1 | width 2 |  |  |
| 9 | 1 | 0 | 1 | borderRadius 2 |  | `fontSizeExtraSmall` (font size, unscaled) |
| 50 | 1 | 0 | 1 | height 1, width 1 |  | `searchWindowHeight` (component size, unscaled), `dimAnimationDuration` (duration, unscaled), `sessionDrinksTabHeight` (component size, unscaled) |
| 240 | 0 | 0 | 2 | minHeight 2 |  |  |
| 560 | 0 | 0 | 2 | maxHeight 2 |  |  |
| 84 | 1 | 0 | 1 | minHeight 2 |  |  |
| 999 | 0 | 0 | 2 | borderRadius 2 |  |  |
| -10 | 2 | 0 | 0 | right 1, top 1 |  |  |
| 45 | 2 | 0 | 0 | height 1, minHeight 1 |  |  |
| 15 | 2 | 0 | 0 | borderRadius 1, padding 1 |  | `fontSizeNormal` (font size, scaled, not exact) |
| -12 | 2 | 0 | 0 | marginRight 1, marginHorizontal 1 |  |  |
| 46 | 2 | 0 | 0 | width 1, minHeight 1 |  |  |
| 0.75 | 2 | 0 | 0 | width 1, height 1 |  |  |
| -18 | 2 | 0 | 0 | right 1, bottom 1 |  |  |
| -14 | 2 | 0 | 0 | right 1, bottom 1 |  |  |
| -36 | 2 | 0 | 0 | right 1, bottom 1 |  |  |
| -6 | 2 | 0 | 0 | right 1, bottom 1 |  |  |
| 11 | 2 | 0 | 0 | borderRadius 1, paddingHorizontal 1 |  | `fontSizeSmall` (font size, scaled, not exact), `lineHeightXSmall` (line height, scaled, not exact) |
| 0.5 | 0 | 0 | 1 | margin 1 |  |  |
| 2.5 | 0 | 0 | 1 | height 1 |  | `floatingActionButtonLiveDotRing` (other, unscaled) |
| 360 | 0 | 0 | 1 | maxWidth 1 |  |  |
| -3 | 1 | 0 | 0 | marginLeft 1 |  |  |
| -9999 | 1 | 0 | 0 | left 1 |  |  |
| -10000 | 1 | 0 | 0 | top 1 |  |  |
| 238 | 1 | 0 | 0 | height 1 |  |  |
| 60 | 1 | 0 | 0 | paddingBottom 1 | mb15 (marginBottom) | `iconSizeSuperLarge` (icon size, unscaled) |
| 3.5 | 1 | 0 | 0 | maxHeight 1 |  |  |
| 38 | 1 | 0 | 0 | height 1 |  |  |
| 66 | 1 | 0 | 0 | height 1 |  |  |
| 440 | 1 | 0 | 0 | maxWidth 1 |  |  |
| 732 | 1 | 0 | 0 | height 1 |  |  |
| 13 | 1 | 0 | 0 | paddingLeft 1 |  | `fontSizeLabel` (font size, scaled, not exact) |
| 320 | 1 | 0 | 0 | maxWidth 1 |  | `extraSmallMobileResponsiveWidthBreakpoint` (breakpoint, unscaled) |
| -9 | 1 | 0 | 0 | top 1 |  |  |

### Every place

#### index

- 0: width 202, borderWidth 476, borderWidth 485, borderWidth 490, borderWidth 499, borderWidth 504, borderWidth 517, borderWidth 522, borderWidth 527, borderWidth 571, marginHorizontal 572, top 646, bottom 647, left 648, right 649, right 656, bottom 657, top 908, left 909, right 910, bottom 911, left 1002, borderRadius 1054, borderWidth 1058, borderTopWidth 1059, borderBottomWidth 1060, borderLeftWidth 1061, borderRightWidth 1062, borderTopRightRadius 1072, borderBottomRightRadius 1073, borderTopLeftRadius 1077, borderBottomLeftRadius 1078, outlineWidth 1083, paddingRight 1196, bottom 1227, left 1228, right 1229, right 1269, top 1292, left 1293, right 1294, left 1335, right 1336, bottom 1337, left 1481, right 1482, minWidth 1543, paddingVertical 1562, minHeight 1688, left 1709, right 1710, left 1723, right 1724, minWidth 1743, minWidth 1785, minWidth 1872, top 2025, right 2026, bottom 2027, left 2028, top 2046, right 2047, bottom 2048, top 2085, bottom 2087, top 2095, right 2096, bottom 2097, left 2098, left 2272, top 2273, bottom 2274, right 2275, borderRadius 2306, marginLeft 2339, right 2346, borderRadius 2363, bottom 2711, right 2712, top 2929, paddingLeft 3052, borderWidth 3053, borderTopRightRadius 3074, borderBottomRightRadius 3075, left 3080, top 3081, right 3092, top 3093, left 3143, top 3144, top 3154, marginLeft 3388
- 2: borderRadius 690 (part of a sum), borderRadius 696 (part of a sum), borderRadius 702 (part of a sum), borderRadius 708 (part of a sum), borderRadius 714 (part of a sum), borderRadius 720 (part of a sum), borderRadius 726 (part of a sum), top 750 (part of a sum), left 752 (part of a sum), left 753 (part of a sum), borderRadius 768 (part of a sum), borderRadius 783 (part of a sum), borderRadius 793 (part of a sum), borderRadius 806 (part of a sum), borderRadius 814 (part of a sum), width 826 (part of a sum), height 829 (part of a sum), borderRadius 831 (part of a sum), borderRadius 841 (part of a sum), borderRadius 866 (part of a sum), borderWidth 1376, borderRadius 1377 (part of a sum), borderWidth 1427, borderWidth 1436, borderRadius 1610 (part of a sum), borderWidth 1611, marginTop 1713 (part of a sum), borderWidth 1715, marginTop 1727 (part of a sum), gap 1787, marginHorizontal 1862, gap 1945, borderRadius 1971 (part of a sum), paddingVertical 1982, borderRadius 2456 (part of a sum), paddingTop 2557, borderWidth 2674, borderWidth 2683, borderRadius 2720 (part of a sum), borderBottomWidth 3121, borderBottomWidth 3180, borderRadius 3316 (part of a sum), borderWidth 3351, borderRadius 3366 (part of a sum), borderWidth 3367, width 3378 (part of a sum), height 3379 (part of a sum), borderWidth 3459, borderWidth 3488, marginTop 3531
- 12: borderRadius 182, marginRight 190, paddingHorizontal 428, marginRight 734 (part of a sum), height 953, marginLeft 1173, columnGap 1174, marginBottom 1242, borderRadius 1243, gap 1254, paddingLeft 1257, top 1301, right 1302, borderRadius 1305, right 1355 (part of a sum), gap 1403, paddingBottom 1410, gap 1422, borderRadius 1426, paddingTop 1483, gap 1508, marginRight 1544, marginHorizontal 1650, borderRadius 1824, marginTop 1860, borderRadius 1881, marginHorizontal 1915, paddingRight 1984, borderRadius 2060, paddingVertical 2150, bottom 2167 (part of a sum), borderRadius 2208, marginRight 2242, paddingVertical 2308, borderRadius 2474, borderRadius 2631, paddingTop 2843, paddingBottom 2844, right 3401, paddingHorizontal 3408, marginTop 3519
- 8: marginRight 160, marginLeft 1165, gap 1280, height 1316, marginBottom 1317, width 1321, height 1322, gap 1363, paddingLeft 1365, marginTop 1395, paddingBottom 1405, gap 1416, paddingBottom 1496, paddingLeft 1537, paddingHorizontal 1563, borderRadius 1564, marginRight 1587, marginBottom 1651, paddingTop 1788, marginTop 1914, marginBottom 1916, marginLeft 2056, bottom 2106, top 2147, borderRadius 2392, paddingHorizontal 2393, paddingRight 2431, paddingVertical 2512, marginRight 2581, marginLeft 2598, marginLeft 2616, borderRadius 2638, marginLeft 2724, borderRadius 2790, gap 2798, marginTop 2837, right 2928, paddingBottom 3051, paddingRight 3070, paddingBottom 3087, paddingBottom 3099, paddingHorizontal 3493, paddingHorizontal 3540, paddingVertical 3566
- 1: borderWidth 183, height 202, borderBottomWidth 215, borderBottomWidth 223, maxHeight 250 (part of a sum), borderWidth 303, borderTopWidth 332, borderBottomWidth 339, borderRightWidth 344, borderTopWidth 351, paddingBottom 421, borderWidth 571, top 822 (part of a sum), right 823 (part of a sum), borderWidth 870, width 1088, height 1088, borderWidth 1124, padding 1204, borderWidth 1367, borderWidth 1565, borderWidth 1918, height 2263, borderTopWidth 2400, borderBottomWidth 2401, borderWidth 2457, borderBottomWidth 2513, height 2586, borderWidth 2719, borderTopWidth 2735, borderWidth 2816, borderBottomWidth 2865, margin 3065
- 16: paddingHorizontal 164, height 383, paddingHorizontal 436, marginHorizontal 1117, height 1348, paddingHorizontal 1396, paddingHorizontal 1425, paddingHorizontal 1484, paddingTop 1506, maxHeight 1526 (part of a sum), paddingRight 1538, paddingBottom 1692, borderRadius 1791, borderRadius 1917, paddingLeft 1928, paddingHorizontal 1962, paddingLeft 1983, padding 2076, paddingLeft 2112, paddingRight 2149, right 2162 (part of a sum), paddingLeft 2176, borderRadius 2363, paddingVertical 2608, height 2635, width 2636, paddingVertical 3355, paddingHorizontal 3356, padding 3457
- 6: borderRadius 159, height 1122, paddingLeft 1141, paddingTop 1263, gap 1315, marginTop 1343, gap 1552, paddingLeft 1597, gap 1599, maxHeight 1701 (part of a sum), paddingBottom 1789, paddingHorizontal 1790, marginBottom 1861, gap 1867, paddingRight 1929, paddingRight 1947, gap 2059, paddingRight 2113, paddingRight 2177, marginLeft 2466, paddingVertical 2497, marginTop 2540, marginLeft 2546, paddingBottom 2568, paddingVertical 3409
- 20: paddingHorizontal 444, paddingHorizontal 452, marginBottom 553, marginHorizontal 572, right 850, left 1026, right 1027, left 1354, right 1355 (part of a sum), paddingHorizontal 1404, paddingHorizontal 1409, width 1433, height 1434, top 1480, paddingTop 1494, paddingHorizontal 1495, paddingHorizontal 1507, paddingHorizontal 1839, left 2158, right 2162 (part of a sum), right 2166, bottom 2167 (part of a sum), padding 2287, paddingHorizontal 2307, paddingHorizontal 2571, paddingHorizontal 2609, paddingLeft 2873, paddingRight 2874, width 2918, height 2919, borderRadius 2949, marginBottom 3422, paddingHorizontal 3423, paddingBottom 3425, paddingHorizontal 3565
- 4: marginRight 738 (part of a sum), marginRight 742 (part of a sum), left 754 (part of a sum), marginBottom 896, marginBottom 903, paddingLeft 955, paddingRight 956, rowGap 1175, borderRadius 1323, gap 1649, padding 1652, paddingTop 1691, height 1712 (part of a sum), paddingVertical 1879, paddingHorizontal 1880, gap 2111, paddingHorizontal 2419, paddingVertical 2432, marginLeft 2439, paddingHorizontal 2541, marginBottom 2838, left 2963, borderRadius 3380 (part of a sum)
- 10: borderRadius 189, right 584, padding 585, paddingRight 1142, height 1255 (part of a sum), paddingTop 1256, top 1268, paddingHorizontal 1304, paddingVertical 1424, borderRadius 1435, width 1448, height 1449, paddingRight 1598, borderRadius 1661, gap 1690, gap 1780, gap 1838, paddingLeft 1946, borderRadius 1948, gap 1981, paddingHorizontal 2129, borderRadius 2684, gap 3480
- 14: borderRadius 256, borderRadius 1143, paddingRight 1366, borderRadius 1653, paddingHorizontal 1693, gap 1747, paddingBottom 1963, borderRadius 2114, borderRadius 2178, borderRadius 2675, gap 3456
- 44: width 168, height 169, height 1255 (part of a sum), paddingRight 1258, width 1270, height 1271, height 1364, height 1394, height 1821, minHeight 1924, width 1991, width 2088, minHeight 2127, minHeight 2175
- 24: height 1303, paddingHorizontal 1390, borderRadius 1486, width 2445, height 2446, width 2472, height 2473, paddingTop 2567, height 2628, width 2629, minHeight 2759, borderRadius 3503
- 3: borderWidth 174, borderWidth 197, height 748 (part of a sum), width 749 (part of a sum), borderRadius 755 (part of a sum), gap 1115, marginTop 1116, borderRadius 1123, gap 1139, gap 1181, gap 1286, right 2086, borderWidth 2692
- -4: top 360, bottom 1025, bottom 2705, right 2706, bottom 2916, right 2917
- 48: width 187, height 188, minHeight 2411, minHeight 2542, height 2789, width 3501, height 3502
- 40: width 157, top 583, width 595 (part of a sum), width 1751, height 1942, paddingLeft 2768, paddingRight 2769
- 22: height 158, borderRadius 170, width 954, borderRadius 1368, paddingRight 1737, paddingRight 2031, width 2959, height 2960
- 18: borderRadius 1588, borderRadius 1714, borderRadius 1840, paddingVertical 3492, height 3538
- 52: paddingTop 1338, paddingRight 2080, height 2642, width 2643, borderRadius 2645, borderRadius 2693
- 5: top 750 (part of a sum), borderRadius 1450
- 7: paddingHorizontal 259, marginTop 2551, paddingBottom 2558
- 28: height 1140, paddingTop 1388, width 1998, height 2947, paddingTop 3424
- 23: paddingTop 3050, paddingTop 3086, paddingTop 3098, paddingTop 3131, height 3156
- 56: paddingLeft 1736, height 2394
- 36: height 1582, minWidth 1583
- -2: marginLeft 563, marginLeft 683, left 2272 (part of a sum), right 2275 (part of a sum)
- -8: bottom 951, left 952, marginLeft 1383, marginLeft 1616
- -1: top 2485, left 2486, right 2487, bottom 2488
- 96: paddingBottom 1389
- 72: width 2054
- 32: height 1561
- 30: width 539, height 540, height 667
- 64: minHeight 1423, maxHeight 2758, maxHeight 2763
- 1.5: borderWidth 1574, minHeight 1700 (part of a sum), borderWidth 2490
- 34: width 1766
- 9: borderRadius 3541
- 50: width 2946
- 84: minHeight 2075
- -10: right 361, top 3400
- 45: height 532, minHeight 2764
- 15: borderRadius 543, padding 2950
- -12: marginRight 1514, marginHorizontal 1520
- 46: width 1820, minHeight 1876
- 0.75: width 2206 (part of a sum), height 2207 (part of a sum)
- -18: right 2672, bottom 2673
- -14: right 2681, bottom 2682
- -36: right 2690, bottom 2691
- -6: right 2699, bottom 2700
- 11: borderRadius 2961, paddingHorizontal 3063
- -3: marginLeft 675
- -9999: left 990
- -10000: top 1001
- 238: height 1473
- 60: paddingBottom 1485
- 3.5: maxHeight 1526 (part of a sum)
- 38: height 1658
- 66: height 1834
- 440: maxWidth 2174
- 732: height 2361
- 13: paddingLeft 2377
- 320: maxWidth 3449
- -9: top 3536

#### styleUtils

- 0: margin src/styles/utils/generators/ModalStyleUtils.ts:81, marginTop src/styles/utils/generators/ModalStyleUtils.ts:139, marginBottom src/styles/utils/generators/ModalStyleUtils.ts:140, borderRadius src/styles/utils/generators/ModalStyleUtils.ts:142, marginTop src/styles/utils/generators/ModalStyleUtils.ts:168, marginBottom src/styles/utils/generators/ModalStyleUtils.ts:169, borderRadius src/styles/utils/generators/ModalStyleUtils.ts:171, borderWidth src/styles/utils/generators/ModalStyleUtils.ts:204, marginLeft src/styles/utils/generators/ModalStyleUtils.ts:274, width src/styles/utils/generators/TooltipStyleUtils/index.ts:294, height src/styles/utils/generators/TooltipStyleUtils/index.ts:295, paddingTop src/styles/utils/index.ts:285, paddingBottom src/styles/utils/index.ts:286 (part of a sum), paddingLeft src/styles/utils/index.ts:287 (part of a sum), paddingRight src/styles/utils/index.ts:288 (part of a sum), bottom src/styles/utils/index.ts:374, right src/styles/utils/index.ts:375, left src/styles/utils/index.ts:376, top src/styles/utils/index.ts:377, paddingLeft src/styles/utils/index.ts:516, paddingRight src/styles/utils/index.ts:517, marginLeft src/styles/utils/index.ts:712, paddingLeft src/styles/utils/index.ts:962, paddingRight src/styles/utils/index.ts:963, paddingLeft src/styles/utils/index.ts:980, paddingRight src/styles/utils/index.ts:981
- 2: width src/styles/utils/generators/ModalStyleUtils.ts:24 (part of a sum), borderLeftWidth src/styles/utils/generators/TooltipStyleUtils/index.ts:298 (part of a sum), borderRightWidth src/styles/utils/generators/TooltipStyleUtils/index.ts:299 (part of a sum), borderRadius src/styles/utils/index.ts:427 (part of a sum), padding src/styles/utils/index.ts:791, marginTop src/styles/utils/index.ts:998, borderWidth src/styles/utils/index.ts:1161
- 12: borderRadius src/styles/utils/index.ts:1289
- 1: borderWidth src/styles/utils/generators/ModalStyleUtils.ts:257, borderWidth src/styles/utils/index.ts:1069, borderWidth src/styles/utils/index.ts:1290, borderWidth src/styles/utils/index.ts:1306, borderWidth src/styles/utils/index.ts:1309
- 6: marginVertical src/styles/utils/index.ts:967, marginTop src/styles/utils/index.ts:982, left src/styles/utils/index.ts:1107
- 20: marginTop src/styles/utils/generators/ModalStyleUtils.ts:139, marginBottom src/styles/utils/generators/ModalStyleUtils.ts:140, marginTop src/styles/utils/generators/ModalStyleUtils.ts:168, marginBottom src/styles/utils/generators/ModalStyleUtils.ts:169
- 4: top src/styles/utils/index.ts:1106, borderLeftWidth src/styles/utils/index.ts:1292
- 40: paddingBottom src/styles/utils/index.ts:1178 (part of a sum)
- 7: marginTop src/styles/utils/index.ts:991, marginBottom src/styles/utils/index.ts:999

#### components

- 0: flexBasis src/components/Charts/DistributionBar/DistributionBar.tsx:68, left src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:147, top src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:162, top src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:216, left src/components/Charts/HourPolar/HourPolar.tsx:236, top src/components/Charts/HourPolar/HourPolar.tsx:237, top src/components/Charts/TrendLine/TrendLine.tsx:168, left src/components/Charts/TrendLine/TrendLine.tsx:169, right src/components/Charts/TrendLine/TrendLine.tsx:170, bottom src/components/Charts/TrendLine/TrendLine.tsx:171, paddingLeft src/components/Modal/BaseModal.tsx:239, paddingRight src/components/Modal/BaseModal.tsx:240, borderWidth src/components/Modal/BaseModal.tsx:260, margin src/components/Modal/ReanimatedModal/index.tsx:262, borderWidth src/components/Modals/FullScreenModal.tsx:52, width src/components/PushNotifications/PushNotificationBanner.tsx:32, marginLeft src/components/SessionInvitesCard.tsx:191, top src/components/SessionPhotoGallery/index.tsx:132, right src/components/SessionPhotoGallery/index.tsx:133, bottom src/components/SessionPhotoGallery/index.tsx:134, left src/components/SessionPhotoGallery/index.tsx:135, top src/components/SessionPhotoGallery/index.tsx:146, right src/components/SessionPhotoGallery/index.tsx:146, bottom src/components/SessionPhotoGallery/index.tsx:146, left src/components/SessionPhotoGallery/index.tsx:146, left src/components/SessionPhotoGallery/index.tsx:164, right src/components/SessionPhotoGallery/index.tsx:165, bottom src/components/SessionPhotoGallery/index.tsx:166, top src/components/SessionPhotoGallery/index.tsx:193, right src/components/SessionPhotoGallery/index.tsx:194, right src/components/SessionPhotoGallery/index.tsx:462, bottom src/components/SessionPhotoGallery/index.tsx:463, top src/components/SignInButtons/GoogleSignIn/index.tsx:217, left src/components/SignInButtons/GoogleSignIn/index.tsx:218, right src/components/SignInButtons/GoogleSignIn/index.tsx:219, bottom src/components/SignInButtons/GoogleSignIn/index.tsx:220, marginLeft src/components/Social/FriendRequestsRow.tsx:109, minWidth src/components/Social/UserOverview.tsx:35, right src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:115, top src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:173, left src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:174, marginLeft src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:192, paddingRight src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:204, marginLeft src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:218, left src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:144, right src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:144, bottom src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:144, left src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:240, top src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:241
- 2: borderRadius src/components/Charts/BarList/BarList.tsx:83 (part of a sum), borderRadius src/components/Charts/BarList/BarList.tsx:92 (part of a sum), borderRadius src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:293 (part of a sum), borderRadius src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:322 (part of a sum), borderRadius src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:330 (part of a sum), borderRadius src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:385, borderRadius src/components/Charts/DistributionBar/DistributionBar.tsx:56 (part of a sum), top src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:200 (part of a sum), left src/components/Charts/HourPolar/HourPolar.tsx:220 (part of a sum), top src/components/Charts/HourPolar/HourPolar.tsx:221 (part of a sum), borderRadius src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:41, borderRadius src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:56, columnGap src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:69, height src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:71, height src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:74, height src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:77, top src/components/Icon/IconWrapperStyles/index.ts:4, borderRadius src/components/Info/HomeBanner.tsx:68 (part of a sum), height src/components/LinkAnimation.tsx:163 (part of a sum), height src/components/LinkAnimation.tsx:217 (part of a sum), borderRadius src/components/LiveSessionCard.tsx:120 (part of a sum), height src/components/PushNotifications/PushNotificationBanner.tsx:32, borderRadius src/components/SessionFeed/SessionFeedWho.tsx:61 (part of a sum), borderRadius src/components/SessionInvitesCard.tsx:49 (part of a sum), borderRadius src/components/SessionInvitesCard.tsx:194 (part of a sum), borderRadius src/components/SessionInvitesCard.tsx:194 (part of a sum), borderWidth src/components/SessionPhotoGallery/index.tsx:114, borderRadius src/components/Social/FriendRequestsRow.tsx:42 (part of a sum), borderRadius src/components/Social/FriendRequestsRow.tsx:42 (part of a sum), paddingVertical src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:20, height src/components/TopTabBar.tsx:36, borderRadius src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:186 (part of a sum), top src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:213 (part of a sum), borderRadius src/screens/DrinkingSession/FriendSessionSummary/FriendSessionPhotos.tsx:217 (part of a sum), borderRadius src/screens/DrinkingSession/FriendSessionSummary/SessionOwnerRow.tsx:63 (part of a sum), borderRadius src/screens/Social/AddFriends/InviteCodeView.tsx:80 (part of a sum), borderRadius src/screens/Social/AddFriends/InviteCodeView.tsx:85 (part of a sum), height src/screens/Statistics/StatisticsScreenSkeleton.tsx:35
- 12: borderRadius src/components/Charts/ChartCard/ChartCard.tsx:30, borderRadius src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:257, borderRadius src/components/Charts/ChartSkeleton/KpiRowSkeleton.tsx:59, left src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:199 (part of a sum), borderRadius src/components/Charts/KpiCard/KpiCard.tsx:141, width src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:39, paddingHorizontal src/components/DateSelectorModal/Calendar.tsx:91, rowGap src/components/DateSelectorModal/index.tsx:15, borderRadius src/components/Info/HomeBanner.tsx:57, borderRadius src/components/Items/MonthlyOverviewCard.tsx:193, left src/components/PushNotifications/PushNotificationBanner.tsx:23, right src/components/PushNotifications/PushNotificationBanner.tsx:24, borderRadius src/components/PushNotifications/PushNotificationBanner.tsx:28, paddingVertical src/components/PushNotifications/PushNotificationBanner.tsx:31, paddingVertical src/components/SharedSession/JoinSessionEntry.tsx:22, gap src/components/SharedSession/JoinSessionEntry.tsx:24, marginHorizontal src/components/Social/FriendRequestsRow.tsx:32, borderRadius src/components/Social/FriendRequestsRow.tsx:34, gap src/components/Social/InviteAppDownloadButtons/index.tsx:30, paddingHorizontal src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx:12, paddingHorizontal src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:23, paddingHorizontal src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:30, paddingHorizontal src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx:11, borderRadius src/components/TipJarPromptCard.tsx:111, paddingHorizontal src/screens/SharedSession/SessionInviteScreen.tsx:81, padding src/screens/Social/AddFriends/InviteCodeView.tsx:89, paddingVertical src/screens/Statistics/StatisticsScreenSkeleton.tsx:31, paddingHorizontal src/screens/Statistics/StatisticsTabs.tsx:114, paddingTop src/screens/Statistics/tabs/OverviewTab.tsx:245, paddingHorizontal src/screens/Statistics/tabs/TrendsTab.tsx:21
- 8: width src/components/Charts/DistributionBar/DistributionBar.tsx:84, height src/components/Charts/DistributionBar/DistributionBar.tsx:85, height src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:136, top src/components/Charts/HourPolar/HourPolar.tsx:193 (part of a sum), paddingHorizontal src/components/DateSelectorModal/Calendar.tsx:76, paddingVertical src/components/DateSelectorModal/Calendar.tsx:92, columnGap src/components/DateSelectorModal/index.tsx:24, marginTop src/components/SharedSession/JoinSessionEntry.tsx:23, paddingVertical src/components/Social/FriendRequestsRow.tsx:38, paddingVertical src/components/Statistics/StatsFilterToolbar/index.tsx:17, rowGap src/components/Statistics/StatsFilterToolbar/index.tsx:18, columnGap src/components/Statistics/StatsFilterToolbar/index.tsx:25, paddingVertical src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:19, rowGap src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:20, columnGap src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:27, columnGap src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:48, borderRadius src/screens/DayOverview/DayOverviewSkeleton.tsx:37, gap src/screens/Social/AddFriends/InviteCodeView.tsx:101, paddingRight src/screens/Social/FriendListScreen.tsx:37, marginTop src/screens/Social/FriendListScreen.tsx:41, columnGap src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:275, gap src/screens/Statistics/tabs/PatternsTab.tsx:43, rowGap src/screens/Statistics/tabs/TrendsTab.tsx:110
- 1: height src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:204, marginHorizontal src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:231, borderWidth src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:294, width src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:381 (part of a sum), height src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:382 (part of a sum), borderWidth src/components/DateSelectorModal/index.tsx:17, top src/components/Icon/IconWrapperStyles/index.ios.ts:4, borderWidth src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx:15, borderWidth src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:26, borderWidth src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:33, borderWidth src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx:14, borderWidth src/screens/Settings/Account/ConnectedAccountsScreen.tsx:443, borderWidth src/screens/SharedSession/SessionInviteScreen.tsx:72, borderWidth src/screens/Social/AddFriends/InviteCodeView.tsx:62, borderWidth src/screens/Social/AddFriends/InviteCodeView.tsx:103, borderTopWidth src/screens/Statistics/tabs/OverviewTab.tsx:243
- 16: width src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:54, width src/components/DateSelectorModal/Calendar.tsx:62, borderRadius src/components/DateSelectorModal/Calendar.tsx:93, padding src/components/DateSelectorModal/index.tsx:14, gap src/components/LinkAnimation.tsx:163, paddingHorizontal src/components/PushNotifications/PushNotificationBanner.tsx:30, paddingHorizontal src/components/Social/FriendListSectionHeader.tsx:19, paddingHorizontal src/components/Social/UserOverview.tsx:29, borderRadius src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx:14, borderRadius src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:25, paddingHorizontal src/components/Statistics/StatsFilterToolbar/index.tsx:16, borderRadius src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:32, borderRadius src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx:13, paddingHorizontal src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:18, borderRadius src/libs/Navigation/guards/TermsReConsentGuard.tsx:72, paddingHorizontal src/screens/SharedSession/SessionInviteScreen.tsx:69, marginTop src/screens/SharedSession/SessionInviteScreen.tsx:76, paddingHorizontal src/screens/SharedSession/SessionInviteScreen.tsx:86, marginTop src/screens/Social/AddFriends/InviteCodeView.tsx:88, paddingHorizontal src/screens/Social/AddFriends/InviteCodeView.tsx:102, paddingTop src/screens/Statistics/StatisticsTabs.tsx:115, height src/screens/Statistics/StatisticsTabs.tsx:118, paddingHorizontal src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:251, paddingHorizontal src/screens/Statistics/tabs/PatternsTab.tsx:39
- 6: rowGap src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:34, columnGap src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:36, columnGap src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:51, columnGap src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:67, paddingBottom src/components/Social/FriendListSectionHeader.tsx:20, paddingVertical src/components/Statistics/StatsFilterToolbar/ComparisonToggle.tsx:13, columnGap src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:19, paddingVertical src/components/Statistics/StatsFilterToolbar/DrinkTypeChipRow.tsx:24, rowGap src/components/Statistics/StatsFilterToolbar/index.tsx:35, columnGap src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:26, rowGap src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:27, paddingVertical src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:31, paddingVertical src/components/Statistics/StatsFilterToolbar/SessionTypeToggle.tsx:12, marginLeft src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:44, gap src/screens/Social/SocialScreen.tsx:35, rowGap src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:49, columnGap src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:63
- 20: paddingHorizontal src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:93, paddingHorizontal src/components/SharedSession/JoinSessionEntry.tsx:21, paddingBottom src/libs/Navigation/guards/TermsReConsentGuard.tsx:73, right src/screens/DayOverview/DayOverviewScreen.tsx:47, bottom src/screens/DayOverview/DayOverviewScreen.tsx:48, paddingTop src/screens/SharedSession/SessionInviteScreen.tsx:70
- 4: borderRadius src/components/Charts/DistributionBar/DistributionBar.tsx:86, marginRight src/components/Charts/DistributionBar/DistributionBar.tsx:88, paddingHorizontal src/components/Charts/KpiCard/KpiCardGroup.tsx:35, paddingVertical src/components/Charts/KpiCard/KpiCardGroup.tsx:36, width src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:71, width src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:74, width src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:77, paddingHorizontal src/components/CountBadge.tsx:15, paddingBottom src/components/DateSelectorModal/Calendar.tsx:77, width src/components/LinkAnimation.tsx:217 (part of a sum), marginVertical src/components/Social/FriendRequestsRow.tsx:33, gap src/components/Social/UserOverview.tsx:41, marginBottom src/screens/Statistics/StatisticsScreenSkeleton.tsx:44, paddingHorizontal src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:144, paddingVertical src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:145, paddingHorizontal src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:192, paddingVertical src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:193
- 10: height src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:40, gap src/components/Social/FriendRequestsRow.tsx:39, paddingVertical src/components/Social/UserOverview.tsx:30, marginTop src/screens/DrinkingSession/FriendSessionSummary/index.tsx:205, width src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:279, height src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:280, width src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:66, height src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:67, borderRadius src/screens/Statistics/tabs/breakdown/MiniLineChart.tsx:57
- 14: columnGap src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:34, borderRadius src/components/QRCodePanel.tsx:18, paddingHorizontal src/components/Social/FriendRequestsRow.tsx:37, gap src/components/Social/UserOverview.tsx:31, borderRadius src/screens/Social/AddFriends/InviteCodeView.tsx:90, paddingHorizontal src/screens/Social/SocialScreen.tsx:31, columnGap src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:49
- 44: minWidth src/components/Statistics/StatsFilterToolbar/RangeSegmentedControl.tsx:36, minHeight src/screens/SharedSession/SessionInviteScreen.tsx:84, minHeight src/screens/Social/AddFriends/InviteCodeView.tsx:98
- 24: width src/components/Charts/DowHourHeatmap/DowHourHeatmap.tsx:201, left src/components/Charts/HourPolar/HourPolar.tsx:192 (part of a sum), paddingBottom src/screens/SharedSession/SessionInviteScreen.tsx:71, paddingBottom src/screens/Statistics/tabs/TrendsTab.tsx:22
- 3: borderRadius src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:233, gap src/components/Social/UserOverview.tsx:36
- -4: marginHorizontal src/components/Charts/ChartSkeleton/KpiRowSkeleton.tsx:46, marginHorizontal src/components/Charts/KpiCard/KpiCardGroup.tsx:28, marginHorizontal src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:137, marginHorizontal src/screens/Statistics/tabs/breakdown/PerTypeWeeklyMultiples.tsx:178
- 48: width src/components/Charts/HourPolar/HourPolar.tsx:194, height src/components/SignInButtons/AppleSignIn/index.ios.tsx:148, minHeight src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:38
- 18: minWidth src/components/CountBadge.tsx:12, height src/components/CountBadge.tsx:13
- 420: maxWidth src/components/SharedSession/JoinSessionLayout.tsx:15, maxWidth src/screens/SharedSession/JoinSessionCodeScreen.tsx:26, maxWidth src/screens/SharedSession/SessionInviteScreen.tsx:64, maxWidth src/screens/Social/AddFriends/InviteCodeView.tsx:57, maxWidth src/screens/Social/AddFriendScreen.tsx:46
- 5: gap src/components/Social/UserOverview.tsx:46, borderRadius src/screens/Statistics/tabs/breakdown/DrinkTypeDonut.tsx:281, borderRadius src/screens/Statistics/tabs/breakdown/DrinkTypeLegend.tsx:68
- 56: minHeight src/components/SharedSession/JoinSessionEntry.tsx:18, minHeight src/components/Social/FriendRequestsRow.tsx:31
- 36: minHeight src/components/Social/FriendListSectionHeader.tsx:15, height src/screens/Social/SocialScreen.tsx:30
- 96: minHeight src/components/Charts/KpiCard/KpiCard.tsx:142, minWidth src/components/DateSelectorModal/index.tsx:28
- 72: minWidth src/components/DateSelectorModal/Calendar.tsx:90, minHeight src/components/Social/UserOverview.tsx:26
- 32: height src/components/Statistics/StatsFilterToolbar/StatsFilterToolbarSkeleton.tsx:31, paddingBottom src/screens/Statistics/tabs/PatternsTab.tsx:38
- 34: width src/components/Charts/BarList/BarList.tsx:98
- 9: borderRadius src/components/CountBadge.tsx:14
- 50: height src/components/DateSelectorModal/Calendar.tsx:43
- 240: minHeight src/components/SessionsCalendar/DayDrillDownSheet.tsx:108, minHeight src/screens/Statistics/StatsDrillDownSheet.tsx:142
- 560: maxHeight src/components/SessionsCalendar/DayDrillDownSheet.tsx:108, maxHeight src/screens/Statistics/StatsDrillDownSheet.tsx:142
- 84: minHeight src/screens/DayOverview/DayOverviewSkeleton.tsx:37
- 999: borderRadius src/screens/Social/AddFriends/InviteCodeView.tsx:104, borderRadius src/screens/Social/SocialScreen.tsx:32
- 0.5: margin src/components/Charts/ChartSkeleton/ChartSkeleton.tsx:383
- 2.5: height src/components/Charts/TrendLine/WeeklyTrendLegend.tsx:55
- 360: maxWidth src/components/Social/NoFriendInfo.tsx:19


## j. How components reach the system

Files that call each hook: `useThemeStyles` 278, `useStyleUtils` 50, `useTheme` 146.

Direct imports by module: variables 74, theme/colors 6, theme/context/ThemeStylesContext 3, utils/FontUtils 2, theme/context/ThemeContext 2, theme 1, index 1, utils 1.

### Past the hooks: the styles, themes, colours or `StyleUtils` themselves

| Place | Module | Names |
| --- | --- | --- |
| src/components/Charts/BaseChart/useChartTheme.ts:3 | `theme/colors` | default |
| src/components/ConfirmContent.tsx:10 | `theme/colors` | default |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:21 | `theme/colors` | default |
| src/components/ThemeProvider.tsx:5 | `theme` | default |
| src/components/ThemeStylesProvider.tsx:4 | `index` | default |
| src/components/ThemeStylesProvider.tsx:7 | `utils` | default |
| src/Kiroku.tsx:42 | `theme/colors` | default |
| src/libs/SessionColorPalettes.ts:2 | `theme/colors` | sessionPaletteColors |
| src/libs/Statistics/drinkKeyMeta.ts:1 | `theme/colors` | default |

### Every direct import

| Place | Module | Names |
| --- | --- | --- |
| src/components/Badge.tsx:13 | `variables` | default |
| src/components/BottomTabBarIcon.tsx:7 | `variables` | default |
| src/components/Charts/BaseChart/useChartTheme.ts:3 | `theme/colors` | default |
| src/components/Charts/ChartSkeleton/KpiRowSkeleton.tsx:6 | `variables` | default |
| src/components/CheckboxWithLabel.tsx:6 | `variables` | default |
| src/components/ConfirmContent.tsx:10 | `theme/colors` | default |
| src/components/ConfirmContent.tsx:11 | `variables` | default |
| src/components/DateSelectorModal/index.tsx:7 | `variables` | default |
| src/components/DeletedSessionBar/useFloatingBarPlace.ts:5 | `variables` | default |
| src/components/DevMenuButton/index.tsx:12 | `variables` | default |
| src/components/DrinkingSessionWindow/DrinkWheel.tsx:24 | `variables` | default |
| src/components/DrinkingSessionWindow/index.tsx:47 | `variables` | default |
| src/components/DrinkingSessionWindow/SessionDrinkList.tsx:17 | `variables` | default |
| src/components/DrinkingSessionWindow/SessionHeader.tsx:24 | `variables` | default |
| src/components/DrinkingSessionWindow/SessionPeopleButton.tsx:18 | `variables` | default |
| src/components/FeatureGate.tsx:9 | `variables` | default |
| src/components/FloatingActionButton.tsx:18 | `variables` | default |
| src/components/HeaderWithBackButton/index.tsx:15 | `variables` | default |
| src/components/Icon/index.tsx:8 | `variables` | default |
| src/components/KirokuLogo/index.tsx:8 | `variables` | default |
| src/components/MenuItem.tsx:23 | `variables` | default |
| src/components/Modal/BaseModal.tsx:21 | `variables` | default |
| src/components/Modal/ReanimatedModal/Backdrop/index.tsx:18 | `variables` | default |
| src/components/Modal/ReanimatedModal/Backdrop/index.web.tsx:18 | `variables` | default |
| src/components/Modal/ReanimatedModal/index.tsx:19 | `variables` | default |
| src/components/NoSessionsInfo.tsx:4 | `variables` | default |
| src/components/OfflineIndicator.tsx:9 | `variables` | default |
| src/components/OpacityView.tsx:10 | `variables` | default |
| src/components/Pressable/PressableWithFeedback.tsx:6 | `variables` | default |
| src/components/SelectionList/BaseSelectionList.tsx:23 | `variables` | default |
| src/components/SessionInvitesCard.tsx:21 | `variables` | default |
| src/components/SessionPhotoViewer/SessionPhotoViewerStage.tsx:21 | `theme/colors` | default |
| src/components/SessionsCalendar/SessionsCalendarCompactSkeleton.tsx:7 | `variables` | default |
| src/components/SessionsCalendar/SessionsCalendarSkeleton.tsx:6 | `variables` | default |
| src/components/SessionsCalendar/WeekRow.tsx:16 | `utils/FontUtils` | default |
| src/components/SessionsCalendar/WeekRow.tsx:17 | `variables` | default |
| src/components/SessionsCalendar/WeekRowSkeleton.tsx:5 | `variables` | default |
| src/components/SharedSession/JoinSessionEntry.tsx:12 | `variables` | default |
| src/components/Skeleton/index.tsx:6 | `variables` | default |
| src/components/Social/FriendListSectionHeader.tsx:10 | `variables` | default |
| src/components/Social/FriendRequestsRow.tsx:17 | `variables` | default |
| src/components/Social/FriendRowSkeleton.tsx:4 | `variables` | default |
| src/components/Social/UserOverviewSkeleton.tsx:5 | `variables` | default |
| src/components/SuccessAnimation.tsx:6 | `variables` | default |
| src/components/SupporterBadge.tsx:8 | `variables` | default |
| src/components/Text.tsx:8 | `utils/FontUtils` | default |
| src/components/Text.tsx:9 | `variables` | default |
| src/components/TextInput/BaseTextInput/index.native.tsx:38 | `variables` | default |
| src/components/TextInput/BaseTextInput/index.tsx:38 | `variables` | default |
| src/components/TextInput/styleConst.ts:1 | `variables` | default |
| src/components/ThemeProvider.tsx:5 | `theme` | default |
| src/components/ThemeProvider.tsx:6 | `theme/context/ThemeContext` | default |
| src/components/ThemeStylesProvider.tsx:4 | `index` | default |
| src/components/ThemeStylesProvider.tsx:5 | `theme/context/ThemeStylesContext` | default |
| src/components/ThemeStylesProvider.tsx:7 | `utils` | default |
| src/components/Tooltip/GenericTooltip.tsx:17 | `variables` | default |
| src/hooks/useOnboardingLayout.ts:3 | `variables` | default |
| src/hooks/useResponsiveLayout/index.native.ts:8 | `variables` | default |
| src/hooks/useResponsiveLayout/index.ts:9 | `variables` | default |
| src/hooks/useStyleUtils.tsx:2 | `theme/context/ThemeStylesContext` | default |
| src/hooks/useTheme.tsx:2 | `theme/context/ThemeContext` | default |
| src/hooks/useThemeStyles.tsx:2 | `theme/context/ThemeStylesContext` | default |
| src/Kiroku.tsx:42 | `theme/colors` | default |
| src/libs/getIsInPhoneFrame/index.web.ts:1 | `variables` | default |
| src/libs/Navigation/AppNavigator/createModalCardStyleInterpolator.ts:7 | `variables` | default |
| src/libs/Navigation/AppNavigator/getRootNavigatorScreenOptions.tsx:14 | `variables` | default |
| src/libs/PopoverWithMeasuredContentUtils.ts:1 | `variables` | default |
| src/libs/SessionColorPalettes.ts:2 | `theme/colors` | sessionPaletteColors |
| src/libs/Statistics/drinkKeyMeta.ts:1 | `theme/colors` | default |
| src/screens/DayOverview/DayOverviewScreen.tsx:31 | `variables` | default |
| src/screens/DrinkingSession/FriendSessionSummary/index.tsx:29 | `variables` | default |
| src/screens/DrinkingSession/SessionCaptionScreen.tsx:17 | `variables` | default |
| src/screens/DrinkingSession/SessionSummaryScreen.tsx:51 | `variables` | default |
| src/screens/ErrorScreen/GenericErrorScreen.tsx:16 | `variables` | default |
| src/screens/HomeScreen.tsx:25 | `variables` | default |
| src/screens/HomeScreenSkeleton.tsx:5 | `variables` | default |
| src/screens/Profile/ReportUserScreen.tsx:33 | `variables` | default |
| src/screens/Settings/Account/EmailScreen.tsx:21 | `variables` | default |
| src/screens/Settings/DeleteAccountScreen.tsx:16 | `variables` | default |
| src/screens/Settings/FeedbackScreen.tsx:18 | `variables` | default |
| src/screens/Settings/ReportBugScreen.tsx:18 | `variables` | default |
| src/screens/Settings/SupportKirokuScreen.tsx:28 | `variables` | default |
| src/screens/SharedSession/SessionInviteScreen.tsx:37 | `variables` | default |
| src/screens/SharedSession/SessionMembersScreen.tsx:41 | `variables` | default |
| src/screens/SignUp/ForgotPasswordScreen.tsx:20 | `variables` | default |
| src/screens/SignUp/SignUpScreenLayout/index.tsx:21 | `variables` | default |
| src/screens/SignUp/SignUpScreenLayout/SignUpScreenContent.tsx:9 | `variables` | default |
| src/screens/Social/AddFriends/InviteCodeView.tsx:23 | `variables` | default |
| src/screens/Social/AddFriendsScreen.tsx:23 | `variables` | default |
| src/screens/Social/SocialScreen.tsx:4 | `variables` | default |
