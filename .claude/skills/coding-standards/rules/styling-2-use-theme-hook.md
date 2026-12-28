---
ruleId: STYLING-2
title: Use the useTheme hook, never import theme files directly
---

## [STYLING-2] Use the useTheme hook, never import theme files directly

### Reasoning

The app supports light and dark themes via a runtime context. Importing a specific theme file (e.g. `import lightTheme from '@styles/theme/themes/light'`) hard-codes one variant and breaks theme switching. The lint config already blocks direct imports of `@styles/theme`, `@styles/theme/themes`, `@styles/theme/colors`, `@styles/index`, and `@styles/utils` for this reason. Components must consume the active theme through `useTheme()`, computed styles through `useThemeStyles()`, and style helpers through `useStyleUtils()`.

### Incorrect

```tsx
import lightTheme from '@styles/theme/themes/light';
import colors from '@styles/theme/colors';

function Card() {
  const StyleUtils = useStyleUtils();
  return (
    <View
      style={[
        StyleUtils.getBackgroundColorStyle(lightTheme.cardBG),
        StyleUtils.getBorderColorStyle(colors.productLight400),
      ]}
    />
  );
}
```

### Correct

```tsx
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';

function Card() {
  const theme = useTheme();
  const styles = useThemeStyles();
  // In a style, a theme color comes from a helper class or a named style.
  // In a prop, it comes from the theme.
  return (
    <View style={[styles.highlightBG, styles.border]}>
      <Icon src={KirokuIcons.Beer} fill={theme.icon} />
    </View>
  );
}
```

---

### Review Metadata

Flag ONLY when ALL of these are true:

- A component or hook imports from `@styles/theme`, `@styles/theme/colors`, `@styles/theme/themes/light`, `@styles/theme/themes/dark`, `@styles/index`, or `@styles/utils`
- The file is not part of the theme system itself (`src/styles/**`)

**DO NOT flag if:**

- The import is type-only (`import type {ThemeColors} from '@styles/theme/types'`) — typing references don't bind to a specific theme variant
- The file is the style system itself defining or composing themes and styles
- The file is `src/libs/SessionColorPalettes.ts` or `src/libs/Statistics/drinkKeyMeta.ts`, which read `colors.ts` outside React
- The file is a generated module or build script that doesn't run inside the React tree

**Search Patterns** (hints for reviewers):

- `from '@styles/theme'`
- `from '@styles/theme/themes/`
- `from '@styles/theme/colors'`
- `from '@styles/index'`
- `from '@styles/utils'`
