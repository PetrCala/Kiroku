# Styling

How to style a component in Kiroku. The system is Expensify's, organised the same way; [`docs/styles.md`](../docs/styles.md) says why, and what was measured. Lint enforces most of this page. What to do when it fails is [at the end](#when-lint-fails).

## Where to define styles

| What you have                                                    | Where it goes                                                                    |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Common spacing, flex, size, border, position                     | Nothing to define: helper classes from `src/styles/utils/*.ts`, like `styles.p3` |
| A style of its own                                               | `staticStyles` in `src/styles/index.ts`                                          |
| A style that depends on a state or a value                       | a function in `dynamicStyles`, same file                                         |
| An object that a library or a DOM element (`<iframe>`) needs raw | `plainStyles`, same file                                                         |
| A computed style that any component could use                    | `StyleUtils`, in `src/styles/utils/index.ts` or `utils/generators/`              |
| A size: font, line height, radius, icon, column                  | `src/styles/variables.ts`                                                        |
| A new shade, or a shadow                                         | `src/styles/theme/colors.ts`                                                     |
| What a colour means in light and dark                            | `src/styles/theme/themes/*.ts`, typed in `theme/types.ts`                        |

Components read all of it through `useThemeStyles()`, `useStyleUtils()` and `useTheme()`. They don't import the files.

### Static, dynamic and plain

`staticStyles(theme)` goes through `StyleSheet.create`, so it holds objects only. Everything else follows from that: a function belongs in `dynamicStyles`, and an object that must stay uncompiled in `plainStyles`. The type check rejects a function among the static styles.

```ts
// staticStyles
countBadgeText: {
  fontWeight: '700',
  textAlign: 'center',
},

// dynamicStyles
sessionColorMarker: (sessionColor: CalendarColors) =>
  ({
    height: variables.sessionColorMarkerSize,
    width: variables.sessionColorMarkerSize,
    alignSelf: 'center',
    backgroundColor: sessionColor,
  }) satisfies ViewStyle,
```

On web, a specific property of a created style beats a general one whatever their order, so `[styles.pl4, styles.p2]` keeps its left padding of 16. With plain objects the later one wins. iOS and Android treat every object the way web treats a created style. A property set to `undefined` clears an earlier value on iOS and Android and does nothing on web, so don't rely on it.

## Colours and text sizes

Neither is ever written by hand in a component.

**Colours** come from `useTheme()`, or from a named style that uses the theme. Take the token that names the role ([STYLING-3](../.claude/skills/coding-standards/rules/styling-3-pick-specific-token.md)). Hex codes, `rgb()` and `hsl()` live under `src/styles/theme/` only. `'transparent'` is fine anywhere.

**Font sizes and line heights** come from `variables`. There are two kinds, and they aren't interchangeable:

- Entries made with `getValueUsingPixelRatio` grow with the text size set on the phone. `fontSizeLabel` is 13, and up to 19 for someone with larger text. `<Text>` turns the system's own scaling off, so this is the only scaling there is. Use these for anything people read.
- Entries that are plain numbers, like `fontSizeHero` (36), stay the same. Use them where the box around the text can't grow.

A screenshot at the normal text size shows no difference between a 13 of one kind and a 13 of the other. So don't swap one for the other to tidy up.

## When to create a new style

If a style would be used once and helper classes can express it, use an array of helper classes:

```tsx
// Bad: a new style for one place
<View style={styles.friendRowHeader} />

// Good
<View style={[styles.flexRow, styles.alignItemsBaseline, styles.mt1]} />
```

Create a named style when the helpers can't express it, or when the same thing turns up in several places. First search `src/styles` for the values. It may exist already, and a second copy drifts from the first as soon as one of them changes.

## The rule of three

The same array of styles on the same kind of element, for the third time, becomes:

- one named style, such as `styles.button`,
- with variants named `elementVariant`, such as `styles.buttonSuccess` and `styles.buttonLarge`,
- and, from three variants on, a component with props: `<Button success large />`.

## No inline styles

Don't write a style object in a `style` prop, or in any `*Style` or `*Styles` prop: not alone, not in an array, not behind `&&` or a ternary. Moving the object to a constant or a `useMemo` gets it past lint, and is the same thing.

```tsx
// Bad
<Text style={[styles.textHeadline, {color: accentColor}]} />
<View style={[styles.p3, {backgroundColor: theme.highlightBG, borderRadius: 12}]} />

// Good
<Text style={[styles.textHeadline, StyleUtils.getColorStyle(accentColor)]} />
<View style={[styles.p3, styles.highlightBG, styles.br3]} />
```

- **Known before rendering:** helper classes or a named style. A colour from the theme counts as known.
- **Known only while rendering** (a measured width, a user's palette): look for a function in `StyleUtils` first, such as `getWidthStyle`, `getHeight`, `getBackgroundColorStyle`, `getColorStyle` or `getBorderColorStyle`. If there is none, add one there, or to `dynamicStyles` if only one component needs it.
- **Animated:** `useAnimatedStyle` stays in the component.

## Naming and reusing styles

- A style made for one component starts with the component's name, then the part: `countBadge`, `countBadgeText` for `CountBadge`.
- A style meant for reuse is named after what it is: `button`, `textLabelSupporting`.
- Don't borrow another component's style because its values fit. Rename it to something general first, then use it in both places.
- Put a new key next to the related ones and leave the order of the others alone. Reordering `index.ts` makes every open branch conflict.
- Keep the names that come from Expensify, even where two of them are equal today.

## Passing styles through props

Name the prop after the element it changes, such as `titleStyles` or `containerStyle`. A plain `style` prop belongs to the root of a simple component. Type it `StyleProp<ViewStyle>` or `StyleProp<TextStyle>`, and put it last in the array, so that the caller wins:

```tsx
<View style={[styles.countBadge, style]} />
```

## Two traps on iOS

Both look right on web and in tests. They only show on a phone.

- **Never put padding and children on the same `LinearGradient`.** iOS counts the padding twice, so the children sit too low. Lay the gradient out as an empty absolute layer behind a padded `View`, as `SessionFeedPhotos` does.
- **Never hide a view that holds a `GestureDetector` with `display: none`.** Its gestures stay dead after it comes back, while taps still work. Use `styles.sessionTabPanelHidden`, plus `aria-hidden`.

## Unused styles

A style that nothing reads any more should go in the same pull request as its last use. To check:

```bash
bun run gh-actions-unused-styles
```

It takes about ten seconds and lists keys of `src/styles/index.ts` that the app doesn't use. A key that only tests read counts as unused. CI runs the same script on pull requests that touch `src`.

## When lint fails

| Message starts with                           | Do this                                                                                                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Don't write a raw colour here                 | Use a `useTheme()` token. If the shade is new, add it to `theme/colors.ts`, name its role in `theme/types.ts`, and give it a value in both themes |
| Don't write a font size or line height        | Use an entry of `variables.ts` of the right kind, [scaled or not](#colours-and-text-sizes), or add one                                            |
| Don't create a style sheet outside src/styles | Use helper classes, or move the style to `staticStyles` under the component's name                                                                |
| Don't write a style object inline             | See [No inline styles](#no-inline-styles)                                                                                                         |
| Do not import colors directly                 | Use `useTheme()`. A colour that is the same in both themes still gets a theme key                                                                 |

Some files hold colours as data: the logo's artwork, the saved session palettes, the example in the language files. They're listed with the reason under "Styling rules" in [`eslint.config.mjs`](../eslint.config.mjs). A new file of that kind goes on the list.

For a single line that can't follow the rule, say why:

```tsx
// eslint-disable-next-line no-restricted-syntax -- <the reason>
```

The comment turns off all the rules above for that line, except the import one (`no-restricted-imports`). Don't add entries to `eslint-suppressions.json`.

Lint can't see everything. It misses colour names (`'black'`), opacity glued onto a colour (`${theme.appColor}33`), sizes that arrive through a constant, and style objects built outside the JSX. Those are left to review.
