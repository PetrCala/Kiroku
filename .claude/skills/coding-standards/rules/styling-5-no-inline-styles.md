---
ruleId: STYLING-5
title: Do not use inline style objects
---

## [STYLING-5] Do not use inline style objects

### Reasoning

Per [`contributingGuides/STYLING.md`](../../../../contributingGuides/STYLING.md), style object literals don't belong in components. Styles come from the shared style system: `useThemeStyles()`, `useStyleUtils()`, or an array of both. An inline object duplicates values the system already names, so the copies drift apart, and nobody finds it when the design changes.

Lint (`no-restricted-syntax`) rejects an object literal written in a style prop, and `StyleSheet.create` outside `src/styles`. Reviewers look for what it misses: the same object built a few lines earlier, or in an options object outside the JSX.

### Incorrect

```tsx
function ChartCard({children}: ChartCardProps) {
  const theme = useTheme();
  const styles = useThemeStyles();
  // Out of the JSX, but still a style object that belongs in the style system
  const cardStyle = {backgroundColor: theme.highlightBG, borderRadius: 12};
  return <View style={[styles.p3, cardStyle]}>{children}</View>;
}
```

### Correct

```tsx
function ChartCard({children}: ChartCardProps) {
  const styles = useThemeStyles();
  return (
    <View style={[styles.p3, styles.highlightBG, styles.br3]}>{children}</View>
  );
}
```

A value known only while rendering goes through a function:

```tsx
<View style={[styles.flex1, StyleUtils.getWidthStyle(measuredWidth)]} />
```

---

### Review Metadata

Flag ONLY when ALL of these are true:

- The changed code builds a style object in a component: in a constant, a `useMemo` or a local function, or in screen options built outside the JSX (`cardStyle: {...}`)
- The object ends up in a style prop
- An equivalent exists in `styles` or `StyleUtils`, or the values belong in the style system (a static style in `staticStyles`, a computed one in `dynamicStyles` or `StyleUtils`)

Also flag an `eslint-disable` of `no-restricted-syntax` on a style that comes without a convincing reason.

**DO NOT flag if:**

- The object is an animated style (`useAnimatedStyle`, `Animated.Value`)
- The prop is not a style (`hitSlop={{top: 8}}`)
- The object is an argument of a `StyleUtils` function or of a function in `styles`
- The code is a test or a mock

**Search Patterns** (hints for reviewers):

- `: ViewStyle = {`, `: TextStyle = {`, `StyleProp<`
- `useMemo(() => ({` next to `width`, `height`, `backgroundColor`, `padding`, `margin`
- `Style: {` in functions and constants that hold screen options
- `eslint-disable` with `no-restricted-syntax`
