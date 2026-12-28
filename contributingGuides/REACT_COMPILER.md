# React Compiler

[React Compiler](https://react.dev/learn/react-compiler) memoizes components and hooks automatically. It's on in both the webpack (web) and Metro (mobile) builds through `babel-plugin-react-compiler`. `config/babel/reactCompilerConfig.js` holds the options, shared by `babel.config.js` and the compliance check.

## React Compiler CI check

The check runs on pull requests that change more than docs, over the changed `.ts` and `.tsx` files.

### What the CI check enforces

The check enforces two rules:

1. **New files must compile.** If you add a new file containing React components or hooks, they must all compile with React Compiler. This prevents new Rules of React violations from entering the codebase.
2. **No regressions.** If a file already compiles on `master` and your PR breaks that, the check fails. This prevents introducing violations into files that were previously compliant.

The check does **not** fail if:

- A file has no React components or hooks (utilities, types, constants are silently skipped)
- A file was already failing to compile on `master` and still fails on your branch (not a regression)

### What to do when the check fails

The CI output shows which files failed, with the compiler error reason, file path, and line number for each failure. Look for lines like:

```
FAILED   src/components/MyComponent.tsx (new file must compile)
    src/components/MyComponent.tsx:42:8: Hooks must always be called in a consistent order...
```

The error messages come directly from React Compiler and describe which [Rule of React](https://react.dev/reference/rules) was violated. See the ["How to fix a particular problem?"](#how-to-fix-a-particular-problem) section below for common fixes.

### Local usage

You can run the same check locally before pushing:

```bash
# Check specific files, directories, or glob patterns
npm run react-compiler-compliance-check check src/components/Foo.tsx
npm run react-compiler-compliance-check check src/components/
npm run react-compiler-compliance-check check "src/hooks/**/*.ts"

# Check only files changed relative to master (same as CI)
npm run react-compiler-compliance-check check-changed

# Show detailed output including files that compiled or were skipped
npm run react-compiler-compliance-check check --verbose src/components/
```

#### Flags

- `--verbose` -- Show detailed output including skipped files and files that compiled successfully.
- `--remote <name>` -- Git remote name for the base branch (default: `origin`).
- `--offline` -- Don't fetch; compare with the local base branch ref.

## How to fix a particular problem?

### A ref from a custom hook: `This value cannot be modified`

Give the variable the `Ref` suffix, so the compiler treats it as a ref:

```diff
-const rerender = useCustomRef();
+const rerenderRef = useCustomRef();
```

### A `SharedValue`: `This value cannot be modified`

Don't assign to `.value`. Use Reanimated's `.set()` and `.get()`:

```diff
-progress.value = 1;
+progress.set(1);
```

### Existing manual memoization could not be preserved. [...]

A manual `useMemo` or `useCallback` is something the compiler can't follow.

If the inferred dependencies don't match the ones you listed, add the missing ones.

### `Unexpected terminal kind optional for ternary test block`

The problem happens when you have a ternary operator and you are using optional chaining `?.` operator:

```tsx
<OfflineWithFeedback
  description={menuItem.description}
  // ❌ such code triggers the error
  brickRoadIndicator={
    PolicyUtils.areSettingsInErrorFields(
      menuItem?.subscribedSettings,
      qboConfig?.errorFields,
    )
      ? CONST.ERROR
      : undefined
  }></OfflineWithFeedback>
```

In this case, `qboConfig?.errorFields` is causing the error, and the solution is to put it outside the ternary test block:

```tsx
// 👇 move optional field outside of a ternary block
const errorFields = qboConfig?.errorFields;

...

<OfflineWithFeedback
    description={menuItem.description}
    // ✅ this code can be compiled successfully now
    brickRoadIndicator={PolicyUtils.areSettingsInErrorFields(menuItem?.subscribedSettings, errorFields) ? CONST.ERROR : undefined}
>
</OfflineWithFeedback>
```

## What if my type of error is not listed here?

This list is actively maintained. If you discover a new error that is not listed and find a way to fix it, please update this documentation and create a PR.
