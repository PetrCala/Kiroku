# Coding standards

The linter is the main reference: [`eslint.config.mjs`](../eslint.config.mjs) builds on `eslint-config-expensify`, `airbnb-typescript` and the `typescript-eslint` type-checked presets. This page covers what you'll meet most often and what the linter can't check.

## Tooling

- **`bun fmt`** formats everything, with the options in `.prettierrc.js`. Run `bun fmt <files>` on what you change (needs Bun 1.5.0 or later).
- **`bun lint`** runs the rules. `bun run lint-changed` checks committed changes against `master` (with ESLint itself where Bun is older than 1.5.0). Older violations are [tolerated for now](#old-lint-violations).
- **TypeScript** runs in strict mode. Run `bun run typecheck` (needs Bun 1.5.0 or later). CI runs the same script.
- **Unit tests** run on Bun (1.5.0 or later): `bun run test` for the suite, `bun test <file>` for one file. Don't run plain `bun test` over several files; they leak into each other without the flag the script sets. The setup is in `bunfig.toml` and `jest/bun/`, and `npm run test:jest` still runs the suite on Jest.
- **React Compiler:** new components and hooks must compile. See [`REACT_COMPILER.md`](REACT_COMPILER.md).

## Old lint violations

`eslint-suppressions.json` counts, per file and rule, the violations that were there before a rule was enforced. The linter reads it by itself (ESLint's [bulk suppressions](https://eslint.org/docs/latest/use/suppressions) format). A file may have as many violations of a rule as its entry allows. One more, and all of them are reported.

- **You fixed one:** lint now fails with "There are suppressions left that do not occur anymore". Run `./scripts/lint.sh <files> --prune-suppressions` and commit `eslint-suppressions.json`.
- **You moved or renamed a file:** its entries don't follow. Fix the violations, or rename the key in `eslint-suppressions.json`.
- **You're writing new code:** don't add entries. Fix the violation, or use an `eslint-disable-next-line` comment that says why.
- **You're turning on a rule:** run the "ESLint suppressions" workflow on your branch (`gh workflow run eslint-suppressions.yml --ref <branch>`). It rebuilds the whole file and commits it.

Most editor plugins don't read the file, so they still mark old violations as errors.

## TypeScript

- Declare object types with `type`, not `interface`.
- Don't declare enums. Use union types.
- Don't use `any` or non-null assertions (`!`). See [below](#avoiding-any-type-violations) for the exception.
- Import types with a separate `import type` statement.

## Imports

Use the path aliases from `tsconfig.json` (`@components`, `@libs`, `@userActions`, `@src` and so on).

Several modules have Kiroku wrappers that must be used instead of the originals, including `Text`, `ScrollView`, pressables and `StatusBar` from React Native. Styles and themes come from the `useThemeStyles`, `useStyleUtils` and `useTheme` hooks. The lint error names the replacement.

## Naming and files

- Name a callback for what it does, not the event it handles: `toggleDetails`, not `onIconClick`.
- Name a non-platform file after what it exports.
- Platform-specific files follow the [README convention](../README.md#platform-specific-file-extensions).
- Put shared constants in `src/CONST.ts` instead of repeating literal values.

## React

- The left side of a conditional render must be a boolean: `{!!count && <Badge />}`. A bare `0` or `''` renders as a text node and crashes on web.
- Don't use `defaultProps`. Use default parameter values.
- All user-facing text goes through `src/languages/*` and follows [`COPY_VOICE.md`](COPY_VOICE.md).
- Change Onyx state only from action files in `src/libs/actions/`.

The `coding-standards` skill in `.claude/skills/` holds the detailed performance and architecture rules.

## Comments

Comment the "why" when the code doesn't show it. Don't restate what the code does.

## JSDocs

- Document a function's params and return value when the names and types don't already explain them.
- Don't put types in JSDoc tags. TypeScript has them, and `jsdoc/no-types` rejects them.
- Every type and property in `src/types/onyx/` needs a JSDoc comment (enforced by lint).

## Avoiding `any` type violations

The rules `@typescript-eslint/no-explicit-any`, `@typescript-eslint/no-unsafe-assignment`, and `@typescript-eslint/no-unsafe-argument` are enforced as errors.

- Prefer proper types over `any`. When a cast to `any` or `ReactElement<any>` is genuinely necessary (e.g., for `cloneElement` with spread props), add the disable comment on the **preceding line**:

  ```ts
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return cloneElement(child as React.ReactElement<any>, {...});
  ```

- Apply the comment consistently. If you add the same pattern in multiple places in a PR, every instance needs the comment.

## Module declarations with single named exports

If a `declare module` block uses a named export (required for module augmentation, because default exports don't work in module declarations), suppress the `import/prefer-default-export` rule on the preceding line:

```ts
// eslint-disable-next-line import/prefer-default-export
export {getReactNativePersistence};
```
