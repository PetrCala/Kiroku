import importAlias from '@dword-design/eslint-plugin-import-alias';
import tsParser from '@typescript-eslint/parser';
import airbnbTypescript from 'eslint-config-airbnb-typescript';
import expensifyConfig from 'eslint-config-expensify';
import prettierConfig from 'eslint-config-prettier';
import jsdoc from 'eslint-plugin-jsdoc';
import react from 'eslint-plugin-react';
import reactCompiler from 'eslint-plugin-react-compiler';
import reactNativeA11Y from 'eslint-plugin-react-native-a11y';
import rulesdir from 'eslint-plugin-rulesdir';
import testingLibrary from 'eslint-plugin-testing-library';
import youDontNeedLodashUnderscore from 'eslint-plugin-you-dont-need-lodash-underscore';
import {defineConfig, globalIgnores} from 'eslint/config';
import globals from 'globals';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import typescriptEslint from 'typescript-eslint';

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

// `eslint-plugin-rulesdir` lets us load rules from arbitrary local directories.
// Point it at `eslint-config-expensify`'s shipped rules so configs that
// reference `rulesdir/<rule>` resolve them.
const require = createRequire(import.meta.url);
const expensifyConfigDirectory = path.dirname(
  require.resolve('eslint-config-expensify/package.json'),
);
rulesdir.RULES_DIR = [
  path.resolve(expensifyConfigDirectory, 'eslint-plugin-expensify'),
];

// The base that `eslint-config-airbnb-typescript` extends. It is CommonJS,
// so it loads through `require`, which needs no file extension.
const airbnbTypescriptShared = require('eslint-config-airbnb-typescript/lib/shared');

const restrictedImportPaths = [
  {
    name: 'react-native',
    importNames: [
      'Alert',
      'useWindowDimensions',
      'StatusBar',
      'TouchableOpacity',
      'TouchableWithoutFeedback',
      'TouchableNativeFeedback',
      'TouchableHighlight',
      'Pressable',
      'Text',
      'ScrollView',
    ],
    message: [
      '',
      "For 'Alert', please use '@components/Alert' instead. 'Alert.alert' does nothing on web.",
      "For 'useWindowDimensions', please use '@src/hooks/useWindowDimensions' instead.",
      "For 'TouchableOpacity', 'TouchableWithoutFeedback', 'TouchableNativeFeedback', 'TouchableHighlight', 'Pressable', please use 'PressableWithFeedback' and/or 'PressableWithoutFeedback' from '@components/Pressable' instead.",
      "For 'StatusBar', please use '@libs/StatusBar' instead.",
      "For 'Text', please use '@components/Text' instead.",
      "For 'ScrollView', please use '@components/ScrollView' instead.",
    ].join('\n'),
  },
  {
    name: 'react-native-gesture-handler',
    importNames: [
      'TouchableOpacity',
      'TouchableWithoutFeedback',
      'TouchableNativeFeedback',
      'TouchableHighlight',
    ],
    message:
      "Please use 'PressableWithFeedback' and/or 'PressableWithoutFeedback' from '@components/Pressable' instead.",
  },
  {
    name: 'react-native-safe-area-context',
    importNames: [
      'useSafeAreaInsets',
      'SafeAreaConsumer',
      'SafeAreaInsetsContext',
    ],
    message:
      "Please use 'useSafeAreaInsets' from '@hooks/useSafeAreaInsets' and/or 'SafeAreaConsumer' from '@components/SafeAreaConsumer' instead.",
  },
  {
    name: 'react',
    importNames: ['CSSProperties'],
    message:
      "Please use 'ViewStyle', 'TextStyle', 'ImageStyle' from 'react-native' instead.",
  },
  {
    name: '@styles/index',
    importNames: ['default', 'defaultStyles'],
    message:
      'Do not import styles directly. Please use the `useThemeStyles` hook instead.',
  },
  {
    name: '@styles/utils',
    importNames: ['default', 'DefaultStyleUtils'],
    message:
      'Do not import StyleUtils directly. Please use the `useStyleUtils` hook instead.',
  },
  {
    name: '@styles/theme',
    importNames: ['default', 'defaultTheme'],
    message:
      'Do not import themes directly. Please use the `useTheme` hook instead.',
  },
  {
    name: 'date-fns/locale',
    message:
      "Do not import 'date-fns/locale' directly. Please use the submodule import instead, like 'date-fns/locale/en-GB'.",
  },
  {
    name: 'lodash/memoize',
    message:
      "lodash's memoize never drops an entry, so its cache only grows. Keep the few values you need yourself.",
  },
  {
    name: 'lodash',
    importNames: ['memoize'],
    message:
      "lodash's memoize never drops an entry, so its cache only grows. Keep the few values you need yourself.",
  },
];

const restrictedImportPatterns = [
  {
    group: ['@styles/theme/themes/**'],
    message:
      'Do not import themes directly. Please use the `useTheme` hook instead.',
  },
  {
    group: [
      '@styles/utils/**',
      '!@styles/utils/FontUtils',
      '!@styles/utils/types',
    ],
    message:
      'Do not import style util functions directly. Please use the `useStyleUtils` hook instead.',
  },
];

const restrictedSyntax = [
  {
    selector: 'TSEnumDeclaration',
    message: "Please don't declare enums, use union types instead.",
  },
];

// The rules of contributingGuides/STYLING.md, one constant per rule. The blocks
// under "Styling rules" below decide which files each one covers.
const STYLING_GUIDE = 'See contributingGuides/STYLING.md.';

// A hex colour, or an rgb()/hsl() with a number written out. A string that only
// gets its numbers at run time (`rgba(${red}, ...)`) is not a raw colour. Text
// has '#' and digits too ('PR #2163'), so a hex counts only as the whole string,
// next to a length or a line style, or in a gradient.
const hexColor = '#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\\w-])';
const rawColor = `/${[
  `^${hexColor}$`,
  `(\\b0|px|em|%|deg|solid|dashed|dotted|inset)\\s+${hexColor}`,
  `${hexColor}\\s+-?(0|[.\\d]+px)\\b`,
  `gradient\\(.*${hexColor}`,
  '\\b(rgb|hsl)a?\\(\\s*[.\\d]',
].join('|')}/i`;
const rawColors = [
  {
    selector: `:matches(Literal[value=${rawColor}], TemplateElement[value.raw=${rawColor}])`,
    message: `Don't write a raw colour here. Use a token from \`useTheme()\` or a named style. A new shade goes into src/styles/theme/colors.ts and gets a meaning in both themes. ${STYLING_GUIDE}`,
  },
];

// A number, or a string that starts with one ('13px'). `raw` has the quotes.
const typeSizeName = '/^(fontSize|lineHeight)$/';
const typeSizeNumber =
  ':matches(Literal[raw=/^["\']?[.\\d]/], UnaryExpression[argument.raw=/^[.\\d]/])';
// What a number can stand in and still be the size: `isBig ? 13 : x`, `13 as T`,
// `Math.min(13, x)`. Not arithmetic: `size * 1.4` is a ratio, not a size.
const typeSizeWrapper =
  ':matches(ConditionalExpression, LogicalExpression, TSAsExpression, TSSatisfiesExpression, CallExpression[callee.object.name="Math"])';
const rawTypeSizes = [
  {
    selector: [
      `Property:matches([key.name=${typeSizeName}], [key.value=${typeSizeName}])`,
      `JSXAttribute[name.name=${typeSizeName}]`,
      `JSXAttribute[name.name=${typeSizeName}] > JSXExpressionContainer`,
      'CallExpression[callee.property.name=/^get(FontSize|LineHeight)Style$/]',
    ]
      .flatMap(parent => [
        `${parent} > ${typeSizeNumber}`,
        `${parent} > ${typeSizeWrapper} > ${typeSizeNumber}`,
      ])
      .join(', '),
    message: `Don't write a font size or line height as a number. Use an entry of src/styles/variables.ts, or add one there. Entries made with getValueUsingPixelRatio grow with the phone's text size, so they don't equal a plain number. ${STYLING_GUIDE}`,
  },
];

const localStyleSheets = [
  {
    selector: [
      'MemberExpression[object.name="StyleSheet"][property.name="create"]',
      'VariableDeclarator[init.name="StyleSheet"] Property[key.name="create"]',
    ].join(', '),
    message: `Don't create a style sheet outside src/styles. Use helper classes, or add a style named after the component to \`staticStyles\` in src/styles/index.ts. ${STYLING_GUIDE}`,
  },
];

const styleName = '/^(style|styles|\\w+Styles?)$/';
const styleProp = `JSXAttribute[name.name=${styleName}]`;
const inlineStyles = [
  {
    selector: [
      // An object in a style prop: alone, in an array, behind `&&` or a ternary,
      // or returned from a function. Not inside a call, because the arguments of
      // `StyleUtils.getX({...})` are fine, and not inside an object already reported.
      `${styleProp} ObjectExpression:not(${styleProp} :matches(CallExpression, ObjectExpression) ObjectExpression)`,
      // The calls that only pass a style on: `StyleSheet.flatten([{...}])`,
      // `StyleSheet.compose(a, {...})`, `Object.assign({}, {...})`.
      `${styleProp} CallExpression[callee.object.name="StyleSheet"] > ObjectExpression`,
      `${styleProp} CallExpression[callee.object.name="StyleSheet"] > ArrayExpression > ObjectExpression`,
      `${styleProp} CallExpression[callee.object.name="Object"][callee.property.name="assign"] > ObjectExpression[properties.length>0]`,
      // `useMemo(() => ({...}))` and `list.map(() => ({...}))`, unless the result is
      // the argument of another call.
      `${styleProp} CallExpression[callee.name!="useAnimatedStyle"] > ArrowFunctionExpression > ObjectExpression:not(${styleProp} CallExpression CallExpression ObjectExpression)`,
      // `screenOptions={{cardStyle: {...}}}`
      `JSXAttribute[name.name=/^(options|\\w+Options)$/] Property[key.name=${styleName}] > ObjectExpression`,
    ].join(', '),
    message: `Don't write a style object inline. Pass an array of helper classes and named styles from \`useThemeStyles()\`. A value known only while rendering goes through a function in \`dynamicStyles\` or \`StyleUtils\`. ${STYLING_GUIDE}`,
  },
];

// A pattern, so that it matches the alias and relative paths alike.
const themeColorsImport = {
  group: ['@styles/theme/colors', '**/styles/theme/colors'],
  message:
    'Do not import colors directly. Please use the `useTheme` hook instead.',
};

// A later block replaces the options of an earlier one, so every block that sets
// one of these two rules has to start from the entries that apply everywhere.
const restrictSyntax = (...rules) => [
  'error',
  ...restrictedSyntax,
  ...rules.flat(),
];
const restrictImports = (...patterns) => [
  'error',
  {
    paths: restrictedImportPaths,
    patterns: [...restrictedImportPatterns, ...patterns],
  },
];

export default defineConfig([
  expensifyConfig,
  typescriptEslint.configs.recommendedTypeChecked,
  typescriptEslint.configs.stylisticTypeChecked,

  // Main TS/TSX/JS/JSX rules block.
  {
    // None of these four shareable configs ships a flat config, so they are
    // written out here: the same plugins, settings and rules, in the order
    // `FlatCompat` used to produce them. `FlatCompat` loads config files
    // through `import-fresh`, which fails outside Node (in Bun, for one).
    extends: [
      // `airbnb-typescript`: its shared base, the base's TS-only override,
      // then the package's React entry point.
      {
        plugins: {'@typescript-eslint': typescriptEslint.plugin},
        languageOptions: {parser: tsParser},
        settings: airbnbTypescriptShared.settings,
        rules: airbnbTypescriptShared.rules,
      },
      {
        files: ['**/*.ts', '**/*.tsx'],
        rules: airbnbTypescriptShared.overrides[0].rules,
      },
      {
        settings: airbnbTypescript.settings,
        rules: airbnbTypescript.rules,
      },
      // `plugin:react-native-a11y/basic`
      {
        plugins: {'react-native-a11y': reactNativeA11Y},
        languageOptions: {
          parserOptions: reactNativeA11Y.configs.basic.parserOptions,
        },
        rules: reactNativeA11Y.configs.basic.rules,
      },
      // `plugin:@dword-design/import-alias/recommended`
      {
        plugins: {'@dword-design/import-alias': importAlias},
        rules: importAlias.configs.recommended.rules,
      },
      // `plugin:you-dont-need-lodash-underscore/all`
      {
        plugins: {
          'you-dont-need-lodash-underscore': youDontNeedLodashUnderscore,
        },
        rules: youDontNeedLodashUnderscore.configs.all.rules,
      },
    ],

    plugins: {
      jsdoc,
      react,
      'react-compiler': reactCompiler,
      'react-native-a11y': reactNativeA11Y,
      'testing-library': testingLibrary,
    },

    languageOptions: {
      parser: tsParser,
      parserOptions: {
        // Type-aware linting: every ESLint run (even a single-file
        // `lint-changed`) builds the FULL TypeScript program from this
        // tsconfig, so each invocation costs ~a `tsc` run in memory. That is
        // why scripts/eslint.sh adapts `--concurrency` and the Node heap ceiling
        // to total RAM; see the RESOURCE POLICY note there before tuning.
        // `bun lint` reads the same tsconfig but needs none of that.
        project: path.resolve(dirname, './tsconfig.json'),
        tsconfigRootDir: dirname,
      },
      globals: {
        ...globals.jest,
        __DEV__: 'readonly',
      },
    },

    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.js',
      '**/*.jsx',
      '**/*.mjs',
      '**/*.cjs',
    ],
    rules: {
      // TypeScript specific rules
      '@typescript-eslint/prefer-enum-initializers': 'error',
      '@typescript-eslint/no-var-requires': 'off',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/array-type': ['error', {default: 'array-simple'}],
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: ['variable', 'property'],
          // Lower case is enabled because of Firebase naming conventions
          format: ['camelCase', 'UPPER_CASE', 'PascalCase', 'snake_case'],
        },
        {
          selector: 'function',
          format: ['camelCase', 'PascalCase'],
        },
        {
          selector: ['typeLike', 'enumMember'],
          format: ['PascalCase'],
        },
        {
          selector: ['parameter', 'method'],
          format: ['camelCase', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
      ],
      '@typescript-eslint/no-restricted-types': [
        'error',
        {
          types: {
            object: "Use 'Record<string, T>' instead.",
          },
        },
      ],
      '@typescript-eslint/consistent-type-imports': [
        'error',
        {
          prefer: 'type-imports',
          fixStyle: 'separate-type-imports',
        },
      ],
      '@typescript-eslint/consistent-type-exports': [
        'error',
        {
          fixMixedExportsWithInlineTypeSpecifier: false,
        },
      ],
      '@typescript-eslint/no-use-before-define': ['error', {functions: false}],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          vars: 'all',
          args: 'after-used',
          // `caughtErrors: 'none'` allows `catch (e) {}` without flagging `e`
          // when it's intentionally ignored. `ignoreRestSiblings: true` allows
          // `const { a, ...rest } = obj` patterns where the named property is
          // pulled off solely to exclude it from the rest. Both mirror
          // Expensify's config.
          caughtErrors: 'none',
          ignoreRestSiblings: true,
        },
      ],

      // ESLint core rules
      'es/no-nullish-coalescing-operators': 'off',
      'es/no-optional-chaining': 'off',

      // Import specific rules
      'import/consistent-type-specifier-style': ['error', 'prefer-top-level'],
      'import/no-extraneous-dependencies': 'off',

      // Rulesdir specific rules
      'rulesdir/no-default-props': 'error',
      'rulesdir/prefer-type-fest': 'error',
      'rulesdir/no-multiple-onyx-in-file': 'off',
      'rulesdir/prefer-underscore-method': 'off',
      'rulesdir/prefer-import-module-contents': 'off',

      // React and React Native specific rules
      'react-native-a11y/has-accessibility-hint': ['off'],
      'react/require-default-props': 'off',
      'react/prop-types': 'off',
      'react/jsx-no-constructed-context-values': 'error',
      // Guard against rendering a falsy non-boolean (e.g. '' or 0) as a bare
      // text node via `{value && <JSX/>}`. On react-native-web an empty string
      // or 0 renders as a real text node, which throws "Unexpected text node
      // ... cannot be a child of a <View>". `coerce` keeps the existing
      // `{!!value && <JSX/>}` style valid; `ternary` also permits
      // `{value ? <JSX/> : null}`.
      'react/jsx-no-leaked-render': [
        'error',
        {validStrategies: ['ternary', 'coerce']},
      ],
      'react-native-a11y/has-valid-accessibility-descriptors': [
        'error',
        {
          touchables: ['PressableWithoutFeedback', 'PressableWithFeedback'],
        },
      ],
      'react-compiler/react-compiler': 'error',

      // Disallow usage of certain functions and imports
      'no-restricted-syntax': restrictSyntax(),
      'no-restricted-properties': [
        'error',
        {
          object: 'Image',
          property: 'getSize',
          message:
            'Usage of Image.getSize is restricted. Please use the width and height that the image picker or `expo-image-manipulator` returns.',
        },
      ],
      'no-restricted-imports': restrictImports(),

      // Other rules
      curly: 'error',
      'you-dont-need-lodash-underscore/throttle': 'off',
      // The suggested alternative (structuredClone) is not supported in Hermes: https://github.com/facebook/hermes/issues/684
      'you-dont-need-lodash-underscore/clone-deep': 'off',
      'prefer-regex-literals': 'off',
      'valid-jsdoc': 'off',
      'jsdoc/no-types': 'error',
      '@lwc/lwc/no-async-await': 'off',
      '@dword-design/import-alias/prefer-alias': [
        'warn',
        {
          alias: {
            '@assets': './assets',
            '@components': './src/components',
            '@hooks': './src/hooks',
            '@firebase/auth': [
              './node_modules/@firebase/auth/dist/index.rn.d.ts',
            ],
            // This is needed up here, if not @libs/actions would take the priority
            '@userActions': './src/libs/actions',
            '@libs': './src/libs',
            '@navigation': './src/libs/Navigation',
            '@styles': './src/styles',
            // This path provides aliases for files like `ONYXKEYS` and `CONST`.
            '@src': './src',
            '@github': './.github',
          },
        },
      ],
    },
  },

  // Styling rules. Each block repeats what still applies to its files.
  {
    files: ['src/**/*.{ts,tsx,js,jsx}'],
    ignores: ['**/__tests__/**', '**/__mocks__/**'],
    rules: {
      'no-restricted-syntax': restrictSyntax(
        rawColors,
        rawTypeSizes,
        localStyleSheets,
        inlineStyles,
      ),
      'no-restricted-imports': restrictImports(themeColorsImport),
    },
  },
  // Files that hold a colour as data, not as a style.
  {
    files: [
      // The mascot's artwork, the same in every theme.
      'src/components/KirokuLogo/**',
      // Session palettes as accounts have them saved.
      'src/libs/SessionColorPalettes.ts',
      // Drawn faces of made-up people, the same in every theme, as photos are.
      'src/components/WhatsNew/pictures/sampleFaces.ts',
      // An example of a colour code, shown to the user.
      'src/languages/**/*.ts',
    ],
    rules: {
      'no-restricted-syntax': restrictSyntax(
        rawTypeSizes,
        localStyleSheets,
        inlineStyles,
      ),
    },
  },
  {
    // These read colors.ts outside React, so no hook can give them a theme.
    files: [
      // The palettes a user can pick.
      'src/libs/SessionColorPalettes.ts',
      // One colour per kind of drink in the charts, the same in every theme.
      'src/libs/Statistics/drinkKeyMeta.ts',
    ],
    rules: {'no-restricted-imports': restrictImports()},
  },
  // The style system itself.
  {
    files: ['src/styles/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': restrictSyntax(rawColors, rawTypeSizes),
      'no-restricted-imports': restrictImports(),
    },
  },
  {
    files: ['src/styles/theme/**/*.{ts,tsx}'],
    rules: {'no-restricted-syntax': restrictSyntax(rawTypeSizes)},
  },
  {
    files: ['src/styles/variables.ts'],
    rules: {'no-restricted-syntax': restrictSyntax(rawColors)},
  },

  // Enforce every Onyx type and its properties to have a JSDoc comment.
  {
    files: ['src/types/onyx/**/*.ts'],
    rules: {
      'jsdoc/require-jsdoc': [
        'error',
        {
          contexts: [
            'TSInterfaceDeclaration',
            'TSTypeAliasDeclaration',
            'TSPropertySignature',
          ],
        },
      ],
    },
  },

  // JS/JSX files: disable type-checked rules (no TS project to consult).
  {
    files: ['**/*.js', '**/*.jsx', '**/*.mjs', '**/*.cjs'],
    ...typescriptEslint.configs.disableTypeChecked,
  },
  {
    files: ['**/*.js', '**/*.jsx', '**/*.mjs', '**/*.cjs'],
    rules: {
      '@typescript-eslint/prefer-nullish-coalescing': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/unbound-method': 'off',
      'jsdoc/no-types': 'off',
      'react/jsx-filename-extension': 'off',
      'rulesdir/no-default-props': 'off',
    },
  },

  // typescript-eslint v8 dropped its formatting/stylistic rules (they moved to
  // `@stylistic/eslint-plugin`). `eslint-config-airbnb-typescript` still references
  // the old `@typescript-eslint/*` names, so ESLint v9 errors out on config load
  // until we explicitly turn them off. Prettier handles formatting anyway.
  {
    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.js',
      '**/*.jsx',
      '**/*.mjs',
      '**/*.cjs',
    ],
    rules: {
      '@typescript-eslint/ban-types': 'off',
      '@typescript-eslint/brace-style': 'off',
      '@typescript-eslint/comma-dangle': 'off',
      '@typescript-eslint/comma-spacing': 'off',
      '@typescript-eslint/func-call-spacing': 'off',
      '@typescript-eslint/indent': 'off',
      '@typescript-eslint/keyword-spacing': 'off',
      '@typescript-eslint/lines-between-class-members': 'off',
      '@typescript-eslint/no-empty-interface': 'off',
      '@typescript-eslint/no-extra-semi': 'off',
      '@typescript-eslint/no-throw-literal': 'off',
      '@typescript-eslint/object-curly-spacing': 'off',
      '@typescript-eslint/padding-line-between-statements': 'off',
      '@typescript-eslint/quotes': 'off',
      '@typescript-eslint/semi': 'off',
      '@typescript-eslint/space-before-blocks': 'off',
      '@typescript-eslint/space-before-function-paren': 'off',
      '@typescript-eslint/space-infix-ops': 'off',
    },
  },

  // Rule prunes triggered by the ESLint v9 / eslint-config-expensify v3 upgrade.
  // Each block below is a deliberate decision to drop rules that either
  // (a) Expensify themselves turned off in their flat config, (b) come from a
  // plugin Kiroku never used, or (c) reflect opinionated Expensify-product
  // preferences that don't match Kiroku's style. See PR description for the
  // numbers and rationale.
  {
    files: [
      '**/*.ts',
      '**/*.tsx',
      '**/*.js',
      '**/*.jsx',
      '**/*.mjs',
      '**/*.cjs',
    ],
    rules: {
      // === Tier 1: mirror Expensify's TS-only off block ===
      // The jsdoc plugin enforces declarations that aren't useful for TS code
      // — TS already documents param names and types. Expensify drops these.
      'jsdoc/require-param': 'off',
      'jsdoc/require-param-type': 'off',
      'jsdoc/check-param-names': 'off',
      'jsdoc/check-tag-names': 'off',
      'jsdoc/check-types': 'off',

      // typescript-eslint v8 enabled these via recommendedTypeChecked /
      // stylisticTypeChecked. They produce a lot of noise on legitimate code
      // patterns (e.g. `.indexOf(x) !== -1` instead of `.includes(x)`).
      // Expensify turns them off.
      '@typescript-eslint/prefer-find': 'off',
      '@typescript-eslint/prefer-includes': 'off',
      '@typescript-eslint/prefer-optional-chain': 'off',
      '@typescript-eslint/prefer-regexp-exec': 'off',
      '@typescript-eslint/no-require-imports': 'off',

      // @typescript-eslint/prefer-promise-reject-errors is duplicated by the
      // base `prefer-promise-reject-errors` rule; keep one. Expensify keeps
      // the base rule.
      '@typescript-eslint/prefer-promise-reject-errors': 'off',
      'prefer-promise-reject-errors': 'error',

      // === Tier 2: drop unicorn entirely ===
      // `eslint-config-expensify` v3 transitively pulls in eslint-plugin-unicorn
      // and enables 5 rules. Kiroku never used unicorn; adopting it is its own
      // decision, not a side-effect of the ESLint upgrade.
      'unicorn/no-array-for-each': 'off',
      'unicorn/prefer-array-find': 'off',
      'unicorn/prefer-set-has': 'off',
      'unicorn/prefer-set-size': 'off',
      'unicorn/prefer-string-replace-all': 'off',

      // === Tier 3: drop opinionated rulesdir rules Kiroku didn't ask for ===
      // These are Expensify-product style preferences shipped via
      // `eslint-config-expensify`. We keep the ones with clear Kiroku value
      // (onyx-connect bans, narrow-hook-dependencies, useState initializers,
      // context-provider-split-values, no-deep-equal-in-memo) but drop the
      // pure-style ones.
      'rulesdir/prefer-early-return': 'off',
      'rulesdir/use-double-negation-instead-of-boolean': 'off',
      'rulesdir/no-acc-spread-in-reduce': 'off',
      'rulesdir/no-negated-variables': 'off',
    },
  },

  // Build/CLI tooling under `scripts/` legitimately writes reports and prompts
  // to stdout/stderr, so the app-wide `no-console` allow-list (debug/error only)
  // doesn't apply. These CLIs also make sequential App Store Connect / Git calls
  // where awaiting in a loop is intentional, so `no-await-in-loop` is relaxed
  // too. Several `.ts` files here (e.g. the CLI arg parser, Git helpers) are
  // vendored from Expensify and kept byte-faithful for easy re-syncs, so we also
  // relax `no-unnecessary-type-assertion` rather than diverging the source.
  // The mascot design tooling under `assets/design/` is the same class of
  // run-by-hand build script (it emits the master logo SVGs).
  {
    files: [
      'scripts/**/*.ts',
      'scripts/**/*.mjs',
      'assets/design/**/*.mjs',
      'assets/design/**/*.cjs',
    ],
    rules: {
      'no-console': 'off',
      'no-await-in-loop': 'off',
      '@typescript-eslint/no-unnecessary-type-assertion': 'off',
    },
  },

  // `eslint-config-expensify` v3 sets
  // `linterOptions.reportUnusedDisableDirectives: 'error'`, which surfaces
  // hundreds of stale `// eslint-disable-next-line <rule>` comments that
  // reference rules removed in tseslint v8 (e.g. `ban-types`,
  // `no-empty-interface`). Demote to 'warn' so `--quiet` hides them and we
  // clean up gradually. Must come after `expensifyConfig`
  // — flat config picks the last-wins linterOptions for each file.
  {
    linterOptions: {
      reportUnusedDisableDirectives: 'warn',
    },
  },

  // The two rules of this config that `bun lint` doesn't have. Off, so that it
  // and ESLint keep reporting the same.
  {
    rules: {
      'lines-around-directive': 'off',
      'spaced-comment': 'off',
    },
  },

  // Disable formatting rules that conflict with Prettier. Must be last.
  prettierConfig,

  globalIgnores([
    'lib/**',
    'src/libs/common/**',
    'local/**',
    'node_modules/**',
    '.claude/**',
    'android/**',
    'ios/Pods/**',
    'ios/build/**',
    'web-build/**',
    // Gitignored build/tool outputs. Without these, a local run after a web
    // build tries to lint dist/'s ~51MB webpack bundles and OOMs the V8 heap.
    // CI never sees them (clean checkouts), so this only affects local runs.
    'dist/**',
    'coverage/**',
    '.rock/**',
    '.expo/**',
    '.firebase/**',
    '.jest/**',
    '.jest-cache/**',
    // Playwright web E2E suite -- typed against its own e2e/web/tsconfig.json,
    // follows Playwright's own conventions rather than the app's lint rules.
    'e2e/**',
    // Compiled GitHub Action bundles (ncc output of the `.ts` source beside
    // each one, see .github/scripts/buildActions.sh). The sources stay linted.
    '.github/actions/javascript/*/index.js',
  ]),
]);
