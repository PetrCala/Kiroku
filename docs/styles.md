# Styles: one system, organised the way Expensify organises it

Kiroku started as a fork of Expensify's App and inherited its styling system. It then grew styles of its own next to it.
This document records what the audit found, what the system looks like after the refactor, and why. How to add a style from
now on is in [`contributingGuides/STYLING.md`](../contributingGuides/STYLING.md). Every place the audit found is in
[`styles-audit.md`](styles-audit.md).

The refactor changes no pixel. It has no feature flag, because there's nothing to switch.

## 1. What the audit found

Measured on `2bfb27ec7` (2026-12-23), against Expensify's `main` of the same day.

| Measure                                                         | Number                                   |
| --------------------------------------------------------------- | ---------------------------------------- |
| Lines under `src/styles`                                        | 7,647 in 80 files                        |
| Largest files                                                   | `index.ts` 3,583, `utils/index.ts` 1,340 |
| Style keys in `index.ts` (Expensify: 1,251)                     | 474                                      |
| Same key and value as Expensify / different value / Kiroku only | 92 / 71 / 311                            |
| Unused style keys, helper classes, variables, theme keys        | 0                                        |
| Other dead entries (fonts, types)                               | 7                                        |
| Lines of commented-out code                                     | 38                                       |
| Groups of keys with equal values                                | 33 (39 keys too many)                    |
| Keys that equal one to three helper classes                     | 32                                       |
| Files with their own `StyleSheet.create` (Expensify: 2)         | 36, with 111 keys                        |
| Inline style objects                                            | 297: 160 static, 137 dynamic             |
| Styles written out in more than one component                   | 33                                       |
| Raw colours outside `theme/colors.ts`                           | 42                                       |
| Raw font sizes and line heights                                 | 31                                       |

What it means:

- **Nothing is dead.** The unused inherited styles were already removed. The size comes from repetition.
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
