# Styling

How to style a component in Kiroku. The system is Expensify's, organised the same way, so that syncs with upstream stay cheap. Lint enforces most of this page. What to do when it fails is [at the end](#when-lint-fails).

## Where to define styles

| What you have                                                           | Where it goes                                                                    |
| ----------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Common spacing, flex, size, border, position                            | Nothing to define: helper classes from `src/styles/utils/*.ts`, like `styles.p3` |
| A style of its own                                                      | `staticStyles` in `src/styles/index.ts`                                          |
| A style that depends on a state or a value                              | a function in `dynamicStyles`, same file                                         |
| An object that must stay uncompiled ([why](#static-dynamic-and-plain))  | `plainStyles`, same file                                                         |
| A computed style that any component could use                           | `StyleUtils`, in `src/styles/utils/index.ts` or `utils/generators/`              |
| A font size, a line height, or a size that several places must agree on | `src/styles/variables.ts`. Any other number stays in the style                   |
| A new shade, or a shadow                                                | `src/styles/theme/colors.ts`                                                     |
| What a colour means in light and dark                                   | `src/styles/theme/themes/*.ts`, typed in `theme/types.ts`                        |

`index.ts` stays one file. Expensify splits its own by kind, not by feature, and splitting ours by feature would have to be undone at every sync.

Components read all of it through `useThemeStyles()`, `useStyleUtils()` and `useTheme()`. The one file they import is `variables`, for a size needed outside a style: an icon's `width` prop, a breakpoint. If the size only ends up in a style, put that style in `src/styles` instead.

### Static, dynamic and plain

`staticStyles(theme)` goes through `StyleSheet.create`, so it holds objects only. Everything else follows from that: a function belongs in `dynamicStyles`, and an object that must stay uncompiled in `plainStyles`. The type check rejects a function among the static styles.

On web a created style loses to the page's focus ring (`web/index.html`) and to the browser's own look of a filled-in field. So a shadow or an outline on anything that can have the focus, such as a button, goes into `plainStyles`, and so do the overrides for such a field. Otherwise the ring replaces the shadow. The rest of `plainStyles` is styles for DOM elements (`<iframe>`) or libraries that read them raw, `pointerEventsBoxNone`, the text shadow `shadowStrong`, and groups of styles such as `offlineFeedback`. The comments there give the reason for each.

```ts
// staticStyles
countBadgeText: {
  fontSize: variables.countBadgeFontSize,
  fontWeight: '700',
  textAlign: 'center',
  color: theme.textLight,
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

**Don't set the same side twice through different property names in one list**, such as `padding` and `paddingLeft`, `margin` and `marginHorizontal`, or `borderWidth` and `borderTopWidth`. The specific name wins on iOS and Android whatever the order, and on web only between created styles. What `StyleUtils`, `dynamicStyles` and `plainStyles` build is plain, and on web a plain object beats a created style: `[{padding: 8}, styles.pl4]` has a left padding of 8 on web and 16 on a phone. When you must override, set the exact same property. Then the later one wins everywhere.

A property set to `undefined` clears an earlier value on iOS and Android and does nothing on web, so don't rely on it.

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

Don't write a style object in a `style` prop, or in any `*Style` or `*Styles` prop, or under such a key of `screenOptions`: not alone, not in an array, not behind `&&` or a ternary. Moving the object to a constant or a `useMemo` gets it past lint, and is the same thing.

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

Some style objects stay outside the system because something needs them that way: the options React Navigation reads, the inside of the modals, texts and text inputs, the safe-area helpers, and code that renders above the style provider, such as `App.tsx`.

## Naming and reusing styles

- A style made for one component starts with the component's name, then the part: `countBadge`, `countBadgeText` for `CountBadge`.
- A style meant for reuse is named after what it is: `button`, `textLabelSupporting`.
- Don't borrow another component's style because its values fit. Rename it to something general first, then use it in both places.
- Put a new key next to the related ones and leave the order of the others alone. Reordering `index.ts` makes every open branch conflict.
- Keep the names that come from Expensify, even where two of them are equal today.

## Passing styles through props

Name the prop after the element it changes, such as `titleStyles` or `containerStyle`. A plain `style` prop belongs to the root of a simple component. Type it `StyleProp<ViewStyle>` or `StyleProp<TextStyle>`, and put it last in the array. The caller then wins wherever both set [the exact same property](#static-dynamic-and-plain):

```tsx
<View style={[styles.countBadge, style]} />
```

## Two traps on iOS

Both look right on web and in tests. They only show on a phone.

- **Never put padding and children on the same `LinearGradient`.** iOS counts the padding twice, so the children sit too low. Lay the gradient out as an empty absolute layer behind a padded `View`, as `SessionFeedPhotos` does.
- **Never hide a view that holds a `GestureDetector` with `display: none`.** Its gestures stay dead after it comes back, while taps still work. Move it out of sight instead, as `SessionTabPager` does, or give it `opacity: 0` and `pointerEvents: 'none'`. Add `aria-hidden` either way.

## Unused styles

A style that nothing reads any more should go in the same pull request as its last use. To check:

```bash
bun run gh-actions-unused-styles
```

It takes about ten seconds and lists keys of `src/styles/index.ts` that the app doesn't use. A key that only tests read counts as unused. It looks at top-level keys only, so a group such as `offlineFeedback` counts as used when any style in it is. CI runs the same script on pull requests that touch `src`.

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

Lint can't see everything. These are left to review:

- **Colours:** names (`'black'`), opacity glued onto a colour (`${theme.appColor}33`), a hex inside markup (`'<path fill="#fff">'`).
- **Sizes:** a number that arrives through a constant or a function argument (`useChartFont(11)`), and arithmetic (`13 * scale`).
- **Style objects:** built outside the JSX, or inside a call. The calls it does check are `StyleSheet.*`, `Object.assign` and a callback that is only the object, like `useMemo(() => ({...}))`.

## Known gaps

None of these has been checked on a phone.

- `bottomTabBarLabel`, `captureChipDetail`, `captureChipText`, `captureSheetLabel`, `microCapsLabel` and `sessionDrinkRowDetail` have a font that grows with the phone's text setting and a line height that doesn't, so they may be cut off at large sizes.
- Some texts ignore the phone's text setting, among them the count badge, the numbers on the KPI cards and the labels of the tabs at the top of a screen.
- `pointerEventsBoxNone` does nothing: it's empty on phones, and on web a plain style can't express it. The strip that holds the undo bar for a deleted session may catch taps next to the bar on wide screens.
- `TextInput/index.tsx` sets three CSS variables that nothing reads.
- The chart theme, the palette preview and the first screen add transparency to a colour in code. Those should be theme keys.
- `CHEVRON_SIZE`, `SHADE_STOPS` and `COUNT_OPACITY` are each repeated between components.

## Decisions for Petr to confirm

| Decision                                                                              | Why                                                                                                           | The other way                         |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| No `typography.ts` and no `<Text variant>`                                            | Expensify added both in July 2026 for a Figma text scale Kiroku doesn't have, and the move touches every text | A project of its own                  |
| `Badge`, `Switch`, `Skeleton`, `Section` and the tab bars keep Kiroku's look and code | Expensify's versions look different                                                                           | Adopt them as a visible design change |
| The provider and hook names stay                                                      | No gain on screen, some risk                                                                                  | Align them during a later sync        |
