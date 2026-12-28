---
ruleId: UI-1
title: Use the correct loading indicator based on navigation context
---

## [UI-1] Use the correct loading indicator based on navigation context

### Reasoning

If loading hangs, users need an escape route. `FullscreenLoadingIndicator` is absolutely positioned over its whole parent and has no way out of its own, so it can cover the navigation (back button, close). When navigation belongs on the screen, keep it visible and use `ActivityIndicator` under it. When there is none, use `FullscreenLoadingIndicator` rather than building a fullscreen loader by hand.

### Incorrect

```tsx
// Header and FullscreenLoadingIndicator in SAME return - use ActivityIndicator
<ScreenWrapper>
  <HeaderWithBackButton title="Settings" />
  <FullscreenLoadingIndicator />
</ScreenWrapper>;

// ActivityIndicator as sole content without navigation - use FullscreenLoadingIndicator
function AuthLoadingPage() {
  return (
    <View
      style={[
        styles.flex1,
        styles.justifyContentCenter,
        styles.alignItemsCenter,
      ]}>
      <ActivityIndicator size="large" />
    </View>
  );
}
```

### Correct

```tsx
// No navigation on this screen
function ValidateLoginPage() {
  return <FullscreenLoadingIndicator />;
}

// Loader and navigation in DIFFERENT returns: OK
function SettingsPage() {
  if (isLoading) {
    return <FullscreenLoadingIndicator />;
  }
  return (
    <ScreenWrapper>
      <HeaderWithBackButton title="Settings" />
      <Content />
    </ScreenWrapper>
  );
}

// Header visible during loading - use ActivityIndicator
function SettingsPage() {
  return (
    <ScreenWrapper>
      <HeaderWithBackButton title="Settings" />
      {isLoading ? (
        <View
          style={[
            styles.flex1,
            styles.justifyContentCenter,
            styles.alignItemsCenter,
          ]}>
          <ActivityIndicator size="large" />
        </View>
      ) : (
        <Content />
      )}
    </ScreenWrapper>
  );
}
```

---

### Review Metadata

Flag ONLY when ANY of these patterns is found:

- `FullscreenLoadingIndicator` and `HeaderWithBackButton` (or other navigation like close button) are **both under the same JSX tree** (not separated by conditionals)
- `ActivityIndicator` as the **sole/main screen content** (flex:1 container, early return) without any navigation component (e.g., `HeaderWithBackButton`, close button) **in the same return statement or conditional branch**

**DO NOT flag if:**

**For `FullscreenLoadingIndicator`:**

- The loader and the navigation are in different conditional branches (separate return statements)

**For `ActivityIndicator`:**

- Used within interactive UI elements (buttons, list items, cards) where user can still interact with surrounding navigation

**Search Patterns** (hints for reviewers):

- `FullscreenLoadingIndicator`
- `FullScreenLoadingIndicator`
- `ActivityIndicator`
