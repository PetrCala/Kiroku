---
ruleId: STYLING-1
title: No raw colors outside the theme
---

## [STYLING-1] No raw colors outside the theme

### Reasoning

Raw colors (hex, `rgb()`, `hsl()`) bypass the theme system, which means they don't respect dark mode, can't be re-skinned for white-label builds, and silently drift apart from the brand palette. All colors must come from a semantic theme token, through `useTheme()` or a named style. Only the palette and theme-mapping files in `src/styles/theme/` hold raw colors, shadows included. The rest of `src/styles`, such as `index.ts` and `variables.ts`, doesn't.

Lint (`no-restricted-syntax`) rejects hex, `rgb()` and `hsl()` literals. Reviewers look for what it misses: color names, opacity glued onto a color, and exceptions without a reason.

### Incorrect

```tsx
function ErrorDot() {
  return <Icon src={KirokuIcons.DotIndicator} fill="#FF4949" />;
}
```

```ts
// src/styles/index.ts
floatingCard: {
  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.16)',
},
```

### Correct

```tsx
import useTheme from '@hooks/useTheme';

function ErrorDot() {
  const theme = useTheme();
  return <Icon src={KirokuIcons.DotIndicator} fill={theme.danger} />;
}
```

---

### Review Metadata

Flag ONLY when ALL of these are true:

- One of these appears in a file under `src/`, outside `src/styles/theme/`:
  - a color name (`'black'`, `'gray'`) given to a color property or prop
  - an opacity suffix glued onto a color (`` `${theme.appColor}33` ``), instead of `StyleUtils.getColorWithOpacity` or a theme token
  - a raw color behind an `eslint-disable` without a convincing reason, or in a file newly added to the exceptions in `eslint.config.mjs`
- It is used as a color value (not as a hash anchor, ID, or unrelated string)

**DO NOT flag if:**

- The color appears in `src/styles/theme/colors.ts` or `src/styles/theme/themes/`: these are the legitimate palette and theme definitions
- The color is `'transparent'`
- The file holds colors as data and `eslint.config.mjs` lists it with the reason: the logo artwork, the saved session palettes, the example in the language files
- The color appears in a test or a mock where a hard-coded reference value is intentional
- Swapping an opacity suffix for a helper would change the color by rounding, and the value is meant to stay

**Search Patterns** (hints for reviewers):

- `backgroundColor:`, `color:`, `borderColor:`, `tintColor:`, `fill:` followed by a string literal
- a template literal that ends in two hex digits: `}33` followed by a backtick
- `eslint-disable` with `no-restricted-syntax`
