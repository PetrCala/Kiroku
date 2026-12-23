# Styles: one system, organised the way Expensify organises it

Kiroku started as a fork of Expensify's App and inherited its styling system. It then grew styles of its own next to it.
This document records what the audit found, what the system looks like after the refactor, and why. How to add a style from
now on is in [`contributingGuides/STYLING.md`](../contributingGuides/STYLING.md). Every place the audit found is in
[`styles-audit.md`](styles-audit.md).

The refactor changes no pixel. It has no feature flag, because there's nothing to switch.

## 1. What the audit found

Measured on `15a69eed2` (2026-12-23), the commit of `master` the change starts from, against Expensify's `main` of the same day.

| Measure                                                         | Before                                   | After                                    |
| --------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------- |
| Lines under `src/styles`                                        | 7,647 in 80 files                        | 8,082 in 80 files                        |
| Largest files                                                   | `index.ts` 3,583, `utils/index.ts` 1,340 | `index.ts` 4,062, `utils/index.ts` 1,318 |
| Style keys in `index.ts` (Expensify: 1,251)                     | 474                                      | 548                                      |
| Same key and value as Expensify / different value / Kiroku only | 92 / 71 / 311                            | not measured                             |
| Unused style keys / helper classes / `StyleUtils` functions     | 34 / 9 / 12                              | 0 / 0 / 0                                |
| Unused variables / theme keys                                   | 6 / 2                                    | 1 / 0                                    |
| Other dead entries (fonts, types)                               | 7                                        | 0                                        |
| Lines of commented-out code                                     | 38                                       | 0                                        |
| Groups of keys with equal values                                | 33 (39 keys too many)                    | 25 (30 keys too many)                    |
| Keys that equal one to three helper classes                     | 32                                       | 9                                        |
| Files with their own `StyleSheet.create` (Expensify: 2)         | 36, with 111 keys                        | 0                                        |
| Inline style objects                                            | 289: 159 static, 130 dynamic             | 30: 8 static, 22 dynamic                 |
| Styles written out in more than one component                   | 33                                       | 0                                        |
| Raw colours outside `theme/colors.ts`                           | 41                                       | 13                                       |
| Raw font sizes and line heights                                 | 31                                       | 0                                        |

"After" was measured on `8ae7fb6c1`. The comparison with Expensify's values was made on `2bfb27ec7`, where `src/styles` is the same.
The one variable without a user is `componentSizeMedium`, which open work needs. Lines and keys went up, because the styles that
components kept for themselves moved in. The equal keys that are left stay under rules 2 and 3 of section 3. Of the 13 raw
colours, 11 add transparency to a colour in code and two are functions that build a colour from numbers.

What it means:

- **What's dead is recent.** The unused inherited styles were removed earlier, and on `2bfb27ec7` every style was in use. Pull request
  2166 then removed the components and options that used the style keys, helpers, sizes and theme keys counted above. The five fonts
  and two types were dead before that. The size comes from repetition.
- **The second system lives in the components.** Expensify, several times larger, has two files with a style sheet of their
  own. Kiroku has 36. The filter pill is written four times, the soft card five times, the live dot four times.
- **Kiroku's `index.ts` missed Expensify's reorganisation of September 2025**, which split one function into static
  styles (compiled by `StyleSheet.create`), functions, and plain objects.
- **Nothing kept order.** Expensify checks for unused styles and raw font sizes in CI. Kiroku had neither.

## 2. How the system is organised now

| Place                                             | Holds                                                                                                                                          |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/styles/variables.ts`                         | Sizes: fonts, line heights, radii, icons, components, columns                                                                                  |
| `src/styles/theme/colors.ts`                      | Every raw colour, the session palettes, and the shadows                                                                                        |
| `src/styles/theme/themes/*.ts`, `theme/types.ts`  | What each colour means, per theme                                                                                                              |
| `src/styles/utils/*.ts`                           | Helper classes: `spacing`, `flex`, `sizing`, `borders`, `positioning`, `display` and so on                                                     |
| `src/styles/index.ts`                             | `staticStyles(theme)` in `StyleSheet.create`, `dynamicStyles(theme)` for functions, `plainStyles(theme)` for objects that must stay uncompiled |
| `src/styles/utils/index.ts`, `utils/generators/*` | `StyleUtils`: functions that compute a style from arguments                                                                                    |
| Components                                        | `useThemeStyles`, `useStyleUtils`, `useTheme`, and arrays of named styles                                                                      |

`index.ts` stays one file. Expensify keeps more than 8,000 lines in one and splits by kind, not by feature. Splitting ours by feature
would be a new invention, and every sync with upstream would have to undo it.

## 3. Rules the refactor followed

1. **Same value, everywhere.** On web, iOS and Android, in both themes, at every text size. If no exact equivalent exists, the
   value gets a name of its own. It's never rounded to a neighbour.
2. **Expensify's names stay**, even where two of them are equal today. That keeps later syncs cheap.
3. **A Kiroku-only key goes** when it means the same as another key, or when it's one to three helper classes used once or
   twice. Keys that are equal by accident stay, because they'd have to be split again at the next design change.
4. **Local style sheets move into `index.ts`** under names that carry the component: `countBadge`, `countBadgeText`.
5. **Order inside `index.ts` stays**, so that open branches rebase cleanly. Functions move to `dynamicStyles`.
6. **Numbers in `index.ts` stay numbers** unless several places must agree on them, or they're font sizes or line heights.
   Those are entries of `variables.ts`. Expensify's sheet does the same.

### Sizes that follow the phone's text setting

Many entries of `variables.ts` go through `getValueUsingPixelRatio` and grow with the text size set on the phone. A plain number
doesn't. `fontSizeLabel` is 13 at the normal setting and up to 19 at larger ones, so replacing a `13` with it looks right in every
screenshot and is wrong for people with larger text. The 31 raw font sizes and line heights got unscaled entries of their own.

### `StyleSheet.create` on web

Web is where the new split could show. With compiled styles, react-native-web lets a specific property beat a general one whatever
their order: `paddingLeft` beats a later `padding`. With plain objects the later one wins. iOS and Android always worked the first
way. In a list that mixes the two, web lets the plain object win whatever the order: `[{padding: 8}, styles.pl4]` has a left
padding of 8 on web and 16 on a phone. Only between two values of the exact same property does the later one win everywhere.
Every place where the order could matter was checked; section 6 has the result.

`lineHeight: undefined` differs too, but it did before this change as well. iOS and Android clear the earlier line height, web
ignores the entry, and compiling the style doesn't change either.

## 4. Decisions for Petr to confirm

| Decision                                                                                  | Why                                                                                                           | The other way                                             |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| The static, dynamic and plain split happens now                                           | It's Expensify's main organising idea, and the type check then rejects a style in the wrong place             | Leave one function and do it after the open branches land |
| No `typography.ts` and no `<Text variant>`                                                | Expensify added both in July 2026 for a Figma text scale Kiroku doesn't have, and the move touches every text | A project of its own, once the feature branches are in    |
| `Badge`, `Switch`, `Skeleton`, `Section` and the tab bars keep Kiroku's look and code     | Expensify's versions look different                                                                           | Adopt them as a visible design change                     |
| The provider and hook names stay                                                          | No gain on screen, some risk                                                                                  | Align them during a later sync                            |
| Lint now rejects raw colours, raw font sizes, local style sheets and inline style objects | Otherwise the second system grows back                                                                        | Keep them as review rules only                            |

## 5. Names that changed

474 keys became 548. 68 went and 142 came, most of them from the components' own style sheets and inline objects. No key that
stays changed its value; `modalBackdrop` only spells black as `#000000` now.

### Style keys removed

| Old key                                                  | Use instead                                            |
| -------------------------------------------------------- | ------------------------------------------------------ |
| `supporterPlanRadioOuter`, `sessionVisibilityChoiceRing` | `radioButton`                                          |
| `supporterPlanRadioInner`, `sessionVisibilityChoiceDot`  | `radioButtonDot`                                       |
| `supporterPlanRadioOuterSelected`                        | `radioButtonSelected`                                  |
| `supporterCtaText`, `tipJarCtaText`                      | `textOnBrand`                                          |
| `servingStepperLabel`, `sessionDrinkStripLabel`          | `microCapsLabel`                                       |
| `tipJarTierNameSelected`, `sessionTabTextActive`         | `textPlainColor`                                       |
| `paletteWeekPreviewSurface`                              | `appBG`                                                |
| `generalSectionTitle`                                    | `textStrong`                                           |
| `avatar`                                                 | `avatarNormal`                                         |
| `avatarMargin`, `avatarMarginChat`                       | `mr3`, `mr0`                                           |
| `avatarMarginSmall`, `avatarMarginSmaller`               | `mr2`                                                  |
| `tipJarReceiptNote`                                      | `tipJarFinePrint`                                      |
| `sidebarLinkActiveText`                                  | `sidebarLinkText`                                      |
| `sessionsCalendarCompactSkeletonNavButton`               | `periodHeaderNavButtonGap`                             |
| `sessionPeopleAvatarOverlap`                             | `StyleUtils.getOverlappingItemStyle`                   |
| `colorPaletteEditButton`                                 | `ph4`                                                  |
| `supporterBadgePill`                                     | `ml0`                                                  |
| `sessionFeedPhotoScale`                                  | `mt1Half`                                              |
| `sessionVisibilityChoices`                               | `gap2`                                                 |
| `periodHeaderCaret`                                      | `ml1`                                                  |
| `sessionsCalendarWeekCellBlank`                          | `flex1`                                                |
| `swipeRow`                                               | `overflowHidden`                                       |
| `sessionNumberLabels`                                    | `flexShrink0`, `ml2`                                   |
| `sessionNumberPieceClip`                                 | `flex1`, `overflowHidden`                              |
| `sessionFeedNameRow`, `signInProviderButtonContent`      | `flexRow`, `alignItemsCenter`, `gap2`                  |
| `sessionPeopleAvatars`                                   | `flexRow`, `alignItemsCenter`                          |
| `sessionMenuHeader`                                      | `ph5`, `pb3`                                           |
| `feedIntroBody`                                          | `ph5`, `pt5`, `pb2`                                    |
| `feedIntroFooter`                                        | `ph5`, `pt4`, `gap3`                                   |
| `menuItemRowFlex`                                        | `flexRow`, `justifyContentBetween`, `alignItemsCenter` |
| `sessionsCalendarHeader`                                 | `flex1`, `ph1`                                         |
| `sessionsCalendarDayNameCell`                            | `flex1`, `alignItemsCenter`                            |

`offlineFeedback` lost its parts `container` and `error`, which nothing read.

### Style keys removed because nothing uses them any more

Pull request 2166 removed the code that used these last, so there's nothing to use instead:

| Removed keys                                                                                                                                                    | Last used by              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `singleAvatar`, `singleAvatarSmall`, `singleAvatarMedium`, `secondAvatar`, `secondAvatarSmall`, `secondAvatarMedium`, `avatarInnerText`, `avatarInnerTextSmall` | `MultipleAvatars`         |
| `secondAvatarSubscript`, `secondAvatarSubscriptCompact`, `secondAvatarSubscriptSmallNormal`, `subscriptIcon`                                                    | `SubscriptAvatar`         |
| `headerBarDesktopHeight`, `headerProgressBarContainer`, `headerProgressBar`, `headerProgressBarFill`                                                            | `HeaderWithBackButton`    |
| `textInputPrefixWrapper`, `textInputPrefix`, `textInputSuffixWrapper`, `textInputSuffix`                                                                        | `BaseTextInput`           |
| `peopleRow`, `selectionListStickyHeader`, `optionsListSectionHeader`                                                                                            | `BaseSelectionList`       |
| `lh16`                                                                                                                                                          | `RadioListItem`           |
| `noLeftBorderRadius`, `noRightBorderRadius`                                                                                                                     | `Button`                  |
| `displayNameTooltipEllipsis`                                                                                                                                    | `DisplayNamesWithTooltip` |
| `shortTermsHorizontalRule`                                                                                                                                      | `ShowMoreButton`          |

### Other names removed

- `variables.avatarChatSpacing` (its styles became margin helpers) and `variables.popoverMenuShadow` (now in `shadows`).
- Five font entries nothing used: `EXP_NEUE_BOLD_ITALIC`, `EXP_NEUE_ITALIC`, `EXP_NEW_KANSAS_MEDIUM_ITALIC`, `MONOSPACE_BOLD`,
  `SYSTEM`. The font files themselves didn't change.
- Two types nothing used: `EreceiptColorStyle` and `WorkspaceColorStyle`.

These lost their last user in pull request 2166 too:

- **`StyleUtils`**: `getAvatarBorderWidth`, `getAvatarExtraFontSizeStyle`, `getBackgroundAndBorderStyle`, `getCharacterPadding`,
  `getContainerStyles`, `getHorizontalStackedAvatarBorderStyle`, `getHorizontalStackedAvatarStyle`,
  `getHorizontalStackedOverlayAvatarStyle`, `getPaddingLeft`, `getPaddingRight`. `getAvatarBorderRadius` is only used inside
  `utils/index.ts` now.
- **Helper classes**: `dInline`, `mnw2`, `mr5`, `mtAuto`, `pl1`, `pr1`, `wAuto`.
- **Sizes**: `contentHeaderDesktopHeight`, `fontSizeMedium`, `iconHeader`, `iconSizeXXXSmall`. `componentSizeMedium` has no user on
  `master` either, but stays, because open work uses it.
- **Theme keys**: `activeComponentBG`, `sidebar`.

### Added outside `index.ts`

- **Theme keys**, with the same value in both themes where the old code had one value: `black`, `chartTrendLine`,
  `confirmImageBG`, `googleButtonBorder`, `googleButtonText`, `nearlyTransparent`.
- **`StyleUtils`** with Expensify's names: `getMaximumHeight`, `getMaximumWidth`, `getOpacityStyle`, `getPaddingBottom`,
  `getTransformScaleStyle`. With names of our own, where Expensify has none: `getAbsolutePositionStyle`, `getAspectRatioStyle`,
  `getBottom`, `getCircleStyle`, `getLeft`, `getMarginBottom`, `getMarginTop`, `getOverlappingItemStyle`, `getPaddingTop`, `getTop`.
- **Helper classes**: `columnGap2`, `rowGap2`, `mhn1`.
- **Sizes**: 25 entries of `variables.ts` for numbers that were written out before, most of them font sizes and line heights.
- **Colours**: `nearlyTransparent`, `googleButtonBorder` and `googleButtonText` in `theme/colors.ts`, and `shadows` next to them.

## 6. How we know nothing changed

| Check                                      | Result                                                                                                          |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| Values of the merged, moved and named keys | 190 names, the same in 20 cases: web, iOS and Android, both themes, text sizes 1, 1.35 and 3 (3 on phones only) |
| Values of the inline objects that went     | 288 places, 139,580 comparisons with sample values, no difference                                               |
| Order of styles on web                     | 329 pairs that set related properties, run through react-native-web's own code, no difference                   |
| Screens on web                             | 262 screens and states in light and dark, 711,108 elements: no pixel and no computed style differs              |

The screens are pictures of `15a69eed2` and of `cfd7e5f9f`, on a made-up account with a stopped clock. Later commits only change
documents. The comparison looks at every pixel and at the computed style of every element. In one picture a clock on a hidden screen
read a minute less. Taken again four times on both builds, that picture was identical each time. The pictures cover all 71 screens that
have a name in `SCREENS.ts`; the five other names there belong to navigators.

The main flow was also walked through on both builds: signing in, a live session, editing, the calendar, friends, statistics, the
settings, dialogs and the keyboard. Both behaved the same. One thing varies on `15a69eed2` itself: when a drink opens in its sheet, the
keyboard focus was on "Done" in five of seven runs and on "Close" in two. After the change it was on "Done" in all seven.

What this doesn't show:

- **iOS and Android weren't photographed.** For them the evidence is the value comparison and a read of the whole diff. Native code
  already resolved every style the way compiled styles do on web.
- **At least 32 named styles aren't reached by any picture**, such as swipe actions and disabled inputs. Their values were compared.
  (Counted on `2bfb27ec7`, without the keys that are gone.)
- The banner for a push notification would now draw its shadow on web, as it does on native. On web it never appears.
- One value was written out: the first avatar in the row of people on a session has `marginLeft: 0` where it had no margin.

Five pairs of styles would have changed on web, because an earlier padding or corner radius started to beat a later one, most often
the caller's. `Button` and `Checkbox` flatten their list for that reason.

### What stays outside the system

30 style objects, each because something wants it that way: the options React Navigation reads (10), the inside of the modals (8),
texts and text inputs (4), the safe-area helpers (3), and five single places such as `App.tsx`, which renders above the style provider.

## 7. Running it again

The change was made by script where a script could do it, then by hand. The scripts aren't part of the final state, because they've
nothing left to do in this repo. They're in the history of pull request 2168, in the parent of the commit
`chore(styles): remove the migration scripts`:

```bash
git fetch origin pull/2168/head
git log --oneline FETCH_HEAD -- scripts/styles-migration   # the newest line is the removal
git checkout <that commit>~1 -- scripts/styles-migration scripts/utils/StyleUsage.ts
```

**A branch that was started before this change** and adds style sheets, inline objects or raw colours: rebase it, get the scripts
as above, and run the steps from the README there (`comments`, `split`, `merge`, `tokens`, `localSheets`, `inline`). Each step does
nothing where there's nothing to do and lists the places it can't handle (`inline` always lists the 30 objects that stay). Then drop
the scripts again. Lint names whatever is left.

**This change on a newer `master`:** take the script commits, run the same steps, then cherry-pick the hand edits.

## 8. Found on the way, not changed

These would change what people see, or go past styling. None has been checked on a phone.

1. **Some labels may be cut off at large text sizes.** `bottomTabBarLabel`, `captureChipDetail`, `captureChipText`,
   `captureSheetLabel`, `microCapsLabel` and `sessionDrinkRowDetail` have a font that grows with the phone's text setting and a line
   height that doesn't.
2. **Some texts ignore the phone's text setting**, among them the count badge, the numbers on the KPI cards and the labels of the
   tabs at the top of a screen. They have plain font sizes.
3. **`pointerEventsBoxNone` does nothing on any platform.** It's empty on phones, and on web a plain style can't express it. The strip
   that holds the undo bar for a deleted session may therefore catch taps next to the bar on wide screens, where the bar stops at 440.
4. **`TextInput/index.tsx` sets three CSS variables** that nothing reads.
5. **Colours made by adding transparency in code** in the chart theme, the palette preview and the first screen. They should be theme
   keys.
6. **Constants repeated between components**: `CHEVRON_SIZE` in four of them, and `SHADE_STOPS` and `COUNT_OPACITY` in the two photo
   strips.
