/**
 * @jest-environment node
 */

/**
 * Covers `scripts/findUnusedStyles.ts` on small made-up checkouts, written to a temporary folder. The script asks the type checker what each
 * access reads, so every fixture carries the little that the types need: the hook, the context and stubs of React and React Native.
 */

/* eslint-disable @typescript-eslint/naming-convention -- the fixtures are keyed by path */
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import {dirname, join} from 'path';
import {ComprehensiveStylesFinder} from '../../scripts/findUnusedStyles';

type Files = Record<string, string>;

const SHARED_FILES: Files = {
  'tsconfig.json': JSON.stringify({
    compilerOptions: {
      module: 'preserve',
      moduleResolution: 'bundler',
      jsx: 'react-native',
      paths: {
        '@hooks/*': ['./src/hooks/*'],
        '@styles/*': ['./src/styles/*'],
        '@src/*': ['./src/*'],
      },
    },
  }),
  'node_modules/react/index.d.ts': `
    declare function useContext<T>(context: {value: T}): T;
    declare function createContext<T>(value: T): {value: T};
    declare const React: {createContext: typeof createContext};
    export {useContext, createContext};
    export default React;
  `,
  'node_modules/react-native/index.d.ts': `
    type Style = {color?: string; width?: number; margin?: number; lineHeight?: number};
    export namespace StyleSheet {
      type NamedStyles<T> = {[P in keyof T]: Style};
      export function create<T extends NamedStyles<T>>(styles: T & NamedStyles<any>): T;
    }
    export function View(props: {style?: unknown}): null;
    export type ViewStyle = Style;
  `,
  'src/styles/theme/types.ts': `
    type ThemeColors = {text: string};
    export type {ThemeColors};
  `,
  'src/styles/theme/context/ThemeStylesContext.ts': `
    import React from 'react';
    import {defaultStyles} from '@styles/index';
    import {DefaultStyleUtils} from '@styles/utils';
    export default React.createContext({styles: defaultStyles, StyleUtils: DefaultStyleUtils});
  `,
  'src/hooks/useThemeStyles.ts': `
    import {useContext} from 'react';
    import ThemeStylesContext from '@styles/theme/context/ThemeStylesContext';
    export default function useThemeStyles() {
      return useContext(ThemeStylesContext).styles;
    }
  `,
  'src/hooks/useStyleUtils.ts': `
    import {useContext} from 'react';
    import ThemeStylesContext from '@styles/theme/context/ThemeStylesContext';
    export default function useStyleUtils() {
      return useContext(ThemeStylesContext).StyleUtils;
    }
  `,
  'src/styles/utils/spacing.ts': `
    export default {m1: {margin: 4}};
  `,
  'src/styles/utils/index.ts': `
    import {defaultStyles} from '..';
    import type {ThemeStyles} from '..';
    const createStyleUtils = (styles: ThemeStyles) => ({});
    const DefaultStyleUtils = createStyleUtils(defaultStyles);
    export default createStyleUtils;
    export {DefaultStyleUtils};
  `,
};

/** The end of every index.ts: the types and the default styles built from the root function. */
const INDEX_EXPORTS = `
  type ThemeStyles = ReturnType<typeof styles>;
  const defaultStyles = styles({text: 'black'});
  export default styles;
  export {defaultStyles};
  export type {ThemeStyles};
`;

/** One \`styles(theme)\` function with every key in it. */
function singleFunction(keys: string): string {
  return `
    import type {ThemeColors} from './theme/types';
    import spacing from './utils/spacing';
    const styles = (theme: ThemeColors) => ({
      ...spacing,
      ${keys}
    }) satisfies Record<string, unknown>;
    ${INDEX_EXPORTS}
  `;
}

/** A root that spreads one function for each kind of style. */
function splitFunctions(functions: string, ...names: string[]): string {
  return `
    import {StyleSheet} from 'react-native';
    import type {ThemeColors} from './theme/types';
    import spacing from './utils/spacing';
    ${functions}
    const styles = (theme: ThemeColors) => ({
      ...spacing,
      ${names.map(name => `...${name}(theme),`).join('\n')}
    });
    ${INDEX_EXPORTS}
  `;
}

/** A component that gets the styles from the hook. */
function component(body: string): string {
  return `
    import {StyleSheet, View} from 'react-native';
    import useThemeStyles from '@hooks/useThemeStyles';
    function Component({flag, name}: {flag: boolean; name: 'first' | 'second'}) {
      const styles = useThemeStyles();
      ${body}
    }
    export default Component;
  `;
}

describe('findUnusedStyles', () => {
  const folders: string[] = [];

  function createFinder(files: Files): ComprehensiveStylesFinder {
    const root = mkdtempSync(join(tmpdir(), 'unused-styles-'));
    folders.push(root);
    Object.entries({...SHARED_FILES, ...files}).forEach(([file, content]) => {
      mkdirSync(dirname(join(root, file)), {recursive: true});
      writeFileSync(join(root, file), content);
    });
    return new ComprehensiveStylesFinder(root);
  }

  /** Unused keys, each with its reason unless that is the plain one. */
  function findUnused(files: Files): string[] {
    const finder = createFinder(files);
    expect(finder.getIndexStructureProblem()).toBeUndefined();
    return finder
      .findUnusedStyles()
      .map(({key, reason}) => (reason === 'unused' ? key : `${key}:${reason}`));
  }

  afterEach(() => {
    folders
      .splice(0)
      .forEach(folder => rmSync(folder, {recursive: true, force: true}));
  });

  describe('reading index.ts', () => {
    it('finds an unused key of a single style function, with its place', () => {
      const finder = createFinder({
        'src/styles/index.ts': singleFunction(`
          usedStyle: {color: 'red'},
          unusedStyle: {color: 'blue'},
        `),
        'src/Component.tsx': component(
          'return <View style={styles.usedStyle} />;',
        ),
      });

      expect(finder.findUnusedStyles()).toEqual([
        {
          key: 'unusedStyle',
          file: 'src/styles/index.ts',
          line: 8,
          column: 11,
          reason: 'unused',
          usedBy: [],
        },
      ]);
    });

    it('reads a root that spreads static, dynamic and plain styles', () => {
      expect(
        findUnused({
          'src/styles/index.ts': splitFunctions(
            `
              const staticStyles = (theme: ThemeColors) =>
                StyleSheet.create({
                  usedStatic: {color: theme.text},
                  unusedStatic: {color: theme.text},
                }) satisfies Record<string, unknown>;
              const dynamicStyles = (theme: ThemeColors) => ({
                usedDynamic: (width: number) => ({width}),
                unusedDynamic: (width: number) => ({width}),
              });
              const plainStyles = (theme: ThemeColors) => {
                return {
                  usedPlain: {color: theme.text},
                  unusedPlain: {color: theme.text},
                };
              };
            `,
            'staticStyles',
            'dynamicStyles',
            'plainStyles',
          ),
          'src/Component.tsx': component(
            'return <View style={[styles.usedStatic, styles.usedDynamic(1), styles.usedPlain, styles.m1]} />;',
          ),
        }),
      ).toEqual(['unusedStatic', 'unusedDynamic', 'unusedPlain']);
    });

    it('reports an unused key in whatever form it is written', () => {
      expect(
        findUnused({
          'src/styles/index.ts': `
            const shorthandStyle = {width: 1};
            const helper = () => ({width: 1});
            ${singleFunction(`
              shorthandStyle,
              calledStyle: helper(),
              typedStyle: {width: 1} satisfies {width: number},
              'quoted-style': {width: 1},
              methodStyle() { return {width: 1}; },
            `)}
          `,
        }),
      ).toEqual([
        'shorthandStyle',
        'calledStyle',
        'typedStyle',
        'quoted-style',
        'methodStyle',
      ]);
    });
  });

  describe('uses that count', () => {
    it('sees destructuring, quoted and conditional keys, and other names for the object', () => {
      expect(
        findUnused({
          'src/styles/index.ts': singleFunction(`
            destructured: {width: 1},
            renamed: {width: 1},
            quoted: {width: 1},
            whenTrue: {width: 1},
            whenFalse: {width: 1},
            throughOtherName: {width: 1},
            first: {width: 1},
            second: {width: 1},
            unusedStyle: {width: 1},
          `),
          'src/Component.tsx': component(`
            const {destructured, renamed: other} = styles;
            const themeStyles = styles;
            return (
              <View
                style={[
                  destructured,
                  other,
                  styles['quoted'],
                  styles[flag ? 'whenTrue' : 'whenFalse'],
                  themeStyles?.throughOtherName,
                  styles[name],
                ]}
              />
            );
          `),
        }),
      ).toEqual(['unusedStyle']);
    });

    it('follows keys that travel as strings, but no other string with that text', () => {
      expect(
        findUnused({
          'src/styles/index.ts': singleFunction(`
            fromTable: {width: 1},
            fromVariable: {width: 1},
            onlyInText: {width: 1},
          `),
          'src/Component.tsx': `
            import type {ThemeStyles} from '@styles/index';
            const TABLE: Record<string, keyof ThemeStyles> = {a: 'fromTable'};
            ${component(`
              const key: keyof ThemeStyles = 'fromVariable';
              const label = 'onlyInText';
              return <View style={[styles[key], styles[TABLE.a], label]} />;
            `)}
          `,
        }),
      ).toEqual(['onlyInText']);
    });

    it('sees a key read by a function that takes only a part of the styles', () => {
      expect(
        findUnused({
          'src/styles/index.ts': singleFunction(`
            picked: {width: 1},
            structural: {width: 1},
            onlyInPickedType: {width: 1},
          `),
          'src/Component.tsx': `
            import type {ThemeStyles} from '@styles/index';
            const readPicked = (part: Pick<ThemeStyles, 'picked' | 'onlyInPickedType'>) => part.picked;
            const readStructural = (part: {structural: {width: number}}) => part;
            ${component(
              'return <View style={[readPicked(styles), readStructural(styles)]} />;',
            )}
          `,
        }),
      ).toEqual(['onlyInPickedType']);
    });

    it('sees a use in a platform file only', () => {
      expect(
        findUnused({
          'src/styles/index.ts': singleFunction('nativeOnly: {width: 1},'),
          'src/Component/index.tsx': component('return null;'),
          'src/Component/index.native.tsx': component(
            'return <View style={styles.nativeOnly} />;',
          ),
        }),
      ).toEqual([]);
    });

    it('sees a use inside StyleUtils, as long as that function is used', () => {
      const utils = `
        import {defaultStyles} from '..';
        import type {ThemeStyles} from '..';
        const createStyleUtils = (styles: ThemeStyles) => ({
          getUsed: () => styles.readByUsedFunction,
          getUnused: () => styles.readByUnusedFunction,
        });
        const DefaultStyleUtils = createStyleUtils(defaultStyles);
        export default createStyleUtils;
        export {DefaultStyleUtils};
      `;
      expect(
        findUnused({
          'src/styles/index.ts': singleFunction(`
            readByUsedFunction: {width: 1},
            readByUnusedFunction: {width: 1},
          `),
          'src/styles/utils/index.ts': utils,
          'src/Component.tsx': `
            import useStyleUtils from '@hooks/useStyleUtils';
            export default () => useStyleUtils().getUsed();
          `,
        }),
      ).toEqual(['readByUnusedFunction:deadChain']);
    });
  });

  describe('things that only look like a use', () => {
    it('ignores a local style, a prop, a variable and a comment of the same name', () => {
      expect(
        findUnused({
          'src/styles/index.ts': singleFunction(`
            container: {width: 1},
            title: {width: 1},
            header: {width: 1},
            footer: {width: 1},
          `),
          'src/Component.tsx': `
            import {StyleSheet, View} from 'react-native';
            const styles = StyleSheet.create({container: {width: 2}});
            const props = {title: 'text'};
            const header = 1;
            // styles.footer
            export default () => <View style={[styles.container, props.title, header]} />;
          `,
        }),
      ).toEqual(['container', 'title', 'header', 'footer']);
    });

    it('lists a key that only a test or a mock reads separately', () => {
      expect(
        findUnused({
          'src/styles/index.ts': singleFunction(`
            testedStyle: {width: 1},
            mockedStyle: {width: 1},
          `),
          'src/hooks/__mocks__/useMocked.ts': `
            import {defaultStyles} from '@styles/index';
            export default () => defaultStyles.mockedStyle;
          `,
          '__tests__/unit/styles.test.ts': `
            import {defaultStyles} from '@styles/index';
            expect(defaultStyles.testedStyle).toBeDefined();
          `,
        }),
      ).toEqual(['testedStyle:testOnly', 'mockedStyle:testOnly']);
    });

    it('names the places that read a key it cannot tell', () => {
      const finder = createFinder({
        'src/styles/index.ts': singleFunction('maybeUsed: {width: 1},'),
        'src/Component.tsx': `
          import type {ThemeStyles} from '@styles/index';
          const read = (styles: ThemeStyles, key: string) => styles[key as keyof ThemeStyles];
          const readAny = (styles: ThemeStyles & Record<string, unknown>, key: string) => styles[key];
          export {read, readAny};
        `,
      });

      expect(finder.findUnusedStyles().map(({key}) => key)).toEqual([
        'maybeUsed',
      ]);
      expect(finder.findOpaqueUses()).toEqual([
        expect.objectContaining({
          file: 'src/Component.tsx',
          line: 3,
          text: 'styles[key as keyof ThemeStyles]',
        }),
        expect.objectContaining({
          file: 'src/Component.tsx',
          line: 4,
          text: 'styles[key]',
        }),
      ]);
    });
  });

  describe('index structure guard', () => {
    it('fails when the file has no default export', () => {
      const finder = createFinder({
        'src/styles/index.ts': `
          const styles = () => ({entryStyle: {width: 1}});
          export {styles, styles as defaultStyles};
        `,
      });
      expect(finder.getIndexStructureProblem()).toContain('export default');
    });

    it.each([
      [
        'yields no definitions',
        'const emptyStyles = (theme: ThemeColors) => theme;',
      ],
      [
        'has no declaration in the file',
        "import {emptyStyles} from './other';",
      ],
    ])('names a spread function that %s', (_name, declaration) => {
      const finder = createFinder({
        'src/styles/other.ts':
          'export const emptyStyles = (theme: unknown) => ({entry: {width: 1}});',
        'src/styles/index.ts': splitFunctions(
          `
            const staticStyles = (theme: ThemeColors) => ({entryStyle: {width: 1}});
            ${declaration}
          `,
          'staticStyles',
          'emptyStyles',
        ),
      });
      expect(finder.getIndexStructureProblem()).toContain('emptyStyles');
    });

    it('fails when the types are missing, instead of calling every key unused', () => {
      const finder = createFinder({
        'node_modules/react-native/index.d.ts': 'export const StyleSheet: any;',
        'src/styles/index.ts': splitFunctions(
          'const staticStyles = (theme: ThemeColors) => StyleSheet.create({entryStyle: {width: 1}});',
          'staticStyles',
        ),
      });
      expect(finder.getIndexStructureProblem()).toContain('entryStyle');
    });
  });
});
