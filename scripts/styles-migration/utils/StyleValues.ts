/**
 * The values of the style system in every case that can change them: each theme on each platform (see `StyleLoader`), and a stable text form to
 * compare them by.
 */
import fs from 'fs';
import path from 'path';
import StyleLoader, {AnimatedStub, STYLE_ENVIRONMENTS} from './StyleLoader';
import type {ModuleExports, StyleEnvironment} from './StyleLoader';

type StyleObject = Record<string, unknown>;

/** One theme on one platform, with everything the style modules export there. */
type StyleCase = {
  /** `ios/dark` */
  label: string;
  environment: StyleEnvironment;
  themeName: string;
  loader: StyleLoader;
  theme: StyleObject;
  styles: StyleObject;
  styleUtils: StyleObject;
  variables: StyleObject;
  colors: StyleObject;
  sessionPaletteColors: StyleObject;
};

function getDefault<T>(module: ModuleExports): T {
  return module.default as T;
}

/** Evaluates the style system of a checkout once per platform and theme. */
function loadStyleCases(
  rootDir: string,
  environments = STYLE_ENVIRONMENTS,
): StyleCase[] {
  return environments.flatMap(environment => {
    const loader = new StyleLoader(rootDir, environment);
    const themes = getDefault<Record<string, StyleObject>>(
      loader.load('src/styles/theme/index'),
    );
    const createStyles = getDefault<(theme: StyleObject) => StyleObject>(
      loader.load('src/styles/index'),
    );
    const createStyleUtils = getDefault<
      (theme: StyleObject, styles: StyleObject) => StyleObject
    >(loader.load('src/styles/utils/index'));
    const colorsModule = loader.load('src/styles/theme/colors');
    return Object.keys(themes)
      .sort()
      .map(themeName => {
        const theme = themes[themeName];
        const styles = createStyles(theme);
        return {
          label: `${environment.name}/${themeName}`,
          environment,
          themeName,
          loader,
          theme,
          styles,
          styleUtils: createStyleUtils(theme, styles),
          variables: getDefault<StyleObject>(
            loader.load('src/styles/variables'),
          ),
          colors: getDefault<StyleObject>(colorsModule),
          sessionPaletteColors: (colorsModule.sessionPaletteColors ??
            {}) as StyleObject,
        };
      });
  });
}

/** Names of the helper modules in `src/styles/utils`: `spacing`, `cursor`, `pointerEventsNone` and so on. */
function getHelperModules(rootDir: string): string[] {
  const folder = path.join(rootDir, 'src/styles/utils');
  return fs
    .readdirSync(folder, {withFileTypes: true})
    .flatMap(entry => {
      if (entry.isDirectory()) {
        return entry.name === 'generators' ? [] : [entry.name];
      }
      const [name, ...rest] = entry.name.split('.');
      return rest.length === 1 && name !== 'index' && name !== 'types'
        ? [name]
        : [];
    })
    .sort();
}

/**
 * Turns a value into plain JSON data with sorted keys. What JSON would drop or blur gets a marker. `undefined` matters most: in a list of
 * styles on iOS and Android `{lineHeight: undefined}` clears the line height that an earlier style set, while a missing key leaves it alone.
 * On web both leave it alone.
 */
function toPlain(
  value: unknown,
  markers: ReadonlyMap<unknown, string> = new Map(),
): unknown {
  const marker = markers.get(value);
  if (marker !== undefined) {
    return marker;
  }
  if (value === undefined) {
    return '<undefined>';
  }
  if (typeof value === 'function') {
    return '<function>';
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return `<${value}>`;
  }
  if (Object.is(value, -0)) {
    return 0;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(item => toPlain(item, markers));
  }
  if (value instanceof AnimatedStub) {
    return {animated: toPlain(value.animated, markers)};
  }
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map(key => [key, toPlain((value as StyleObject)[key], markers)]),
  );
}

/** Two values are the same style exactly when this text is the same. */
function toText(
  value: unknown,
  markers?: ReadonlyMap<unknown, string>,
): string {
  return JSON.stringify(toPlain(value, markers));
}

export {getHelperModules, loadStyleCases, toPlain, toText};
export type {StyleCase, StyleObject};
