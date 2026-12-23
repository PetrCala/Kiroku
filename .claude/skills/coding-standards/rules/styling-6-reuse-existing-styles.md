---
ruleId: STYLING-6
title: Reuse an existing style or StyleUtils helper before adding one
---

## [STYLING-6] Reuse an existing style or StyleUtils helper before adding one

### Reasoning

Before a new key goes into `src/styles`, look for what's there: helper classes in `src/styles/utils/*.ts` (spacing, flex, sizing, borders, positioning), named styles in `src/styles/index.ts`, and functions in `StyleUtils`. A duplicate is invisible to the next contributor and drifts from the original as soon as one of the two changes. A key used once that equals a few helper classes only adds a name to look up.

### Incorrect

```ts
// src/styles/index.ts
calendarHeaderTitle: {
  flexDirection: 'row',
  justifyContent: 'center',
  alignItems: 'center',
},
```

### Correct

```tsx
<View
  style={[styles.flexRow, styles.justifyContentCenter, styles.alignItemsCenter]}
/>
```

---

### Review Metadata

Flag ONLY when ALL of these are true:

- The changed code adds a named style to `src/styles/index.ts`, or a function to `StyleUtils`
- One of these exists: a style with the same properties and values, a `StyleUtils` function that returns the same, or an array of one to three helper classes that equals it
- Swapping it in renders the same on web, iOS and Android, in both themes and at every text size

**DO NOT flag if:**

- The array of helper classes would be repeated in three or more places (the rule of three asks for a named style there)
- The closest match differs in any value. Name the new value instead of rounding it to a neighbor
- The match has a plain number where the new style has a `variables` entry that grows with the phone's text size, or the other way around
- The two styles are equal by accident and mean different things, such as an avatar's margin and a badge's
- The key comes from Expensify under its original name
- The code is a test or a mock

**Search Patterns** (hints for reviewers):

- keys added in `src/styles/index.ts` and `src/styles/utils/`
- `padding:`, `margin:`, `flex:`, `flexDirection:`, `alignItems:` as the only properties of a new style
- `backgroundColor:` alone with a theme color (`StyleUtils.getBackgroundColorStyle`, or a named background such as `highlightBG`)
