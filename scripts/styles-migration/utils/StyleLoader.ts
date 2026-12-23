/* eslint-disable max-classes-per-file -- the animated stub belongs to the loader */
/**
 * Loads the style modules (`src/styles/**`) of any checkout outside the app, once per platform.
 *
 * A module is compiled with TypeScript and run with a `require` that picks platform files in the order the real bundler does
 * (Metro on iOS and Android, webpack on web). React Native is replaced by a stub that holds the few things styles read:
 * `Platform`, `PixelRatio`, `StyleSheet` and `Animated`. So one process can hold the web, iOS and Android styles next to each other.
 */
import fs from 'fs';
import {createRequire} from 'module';
import path from 'path';
import ts from 'typescript';
import vm from 'vm';

type StylePlatform = 'web' | 'ios' | 'android';

type StyleEnvironment = {
  /** Short label, used in dumps and reports. */
  name: string;
  platform: StylePlatform;
  /** What `PixelRatio.getFontScale()` returns: the text size chosen in the phone's settings. */
  fontScale: number;
  /** What the browser says it is. Only on web. */
  navigator?: {userAgent: string; platform: string};
};

type ModuleExports = Record<string, unknown>;

type LoadedModule = {exports: ModuleExports};

const SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const CHROME =
  'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const MAC_CHROME = {
  userAgent: `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${CHROME}`,
  platform: 'MacIntel',
};

/**
 * Every combination a style value can depend on. A name without a scale is at 1.
 *
 * `getValueUsingPixelRatio(value, max)` in `variables.ts` grows with the phone's text size, a plain number doesn't. At scale 1 a `15` and
 * `variables.fontSizeNormal` look the same, and 1.35 tells them apart. At 3, about the most iOS allows, every such size has reached its
 * maximum, which tells two sizes apart that only differ in that. react-native-web itself always reports 1, so `web@1.35` never happens in the
 * app. It's there to catch a scaled size that takes the place of a plain one in a style only the web has.
 */
const STYLE_ENVIRONMENTS: StyleEnvironment[] = [
  {name: 'web', platform: 'web', fontScale: 1, navigator: MAC_CHROME},
  {name: 'web@1.35', platform: 'web', fontScale: 1.35, navigator: MAC_CHROME},
  {
    name: 'web-safari',
    platform: 'web',
    fontScale: 1,
    navigator: {userAgent: SAFARI, platform: 'MacIntel'},
  },
  {
    name: 'web-windows',
    platform: 'web',
    fontScale: 1,
    navigator: {
      userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME}`,
      platform: 'Win32',
    },
  },
  {name: 'ios', platform: 'ios', fontScale: 1},
  {name: 'ios@1.35', platform: 'ios', fontScale: 1.35},
  {name: 'ios@3', platform: 'ios', fontScale: 3},
  {name: 'android', platform: 'android', fontScale: 1},
  {name: 'android@1.35', platform: 'android', fontScale: 1.35},
  {name: 'android@3', platform: 'android', fontScale: 3},
];

/** `resolve.extensions` of config/webpack/webpack.common.ts, in its order. */
const WEBPACK_EXTENSIONS = [
  '.web.js',
  '.website.js',
  '.js',
  '.jsx',
  '.web.ts',
  '.website.ts',
  '.website.tsx',
  '.ts',
  '.web.tsx',
  '.tsx',
  '.json',
];

/** Metro tries `.ios`/`.android`, then `.native`, then the plain file, for one extension after the other. */
const METRO_EXTENSIONS = ['.js', '.jsx', '.json', '.ts', '.tsx'];

function getExtensions(platform: StylePlatform): string[] {
  if (platform === 'web') {
    return WEBPACK_EXTENSIONS;
  }
  return METRO_EXTENSIONS.flatMap(extension => [
    `.${platform}${extension}`,
    `.native${extension}`,
    extension,
  ]);
}

/** Packages without any native or browser code, loaded as they are. */
const REAL_PACKAGES = /^(lodash|date-fns|date-fns-tz)(\/|$)/;

/** Path aliases for a checkout without a readable tsconfig.json, such as a test fixture. */
const DEFAULT_ALIASES: ReadonlyArray<[alias: string, folder: string]> = [
  ['@components', 'src/components'],
  ['@hooks', 'src/hooks'],
  ['@libs', 'src/libs'],
  ['@src', 'src'],
  ['@styles', 'src/styles'],
];

/** Compiled source by file name. The compiled text is the same on every platform. */
const compiledSources = new Map<string, string>();

function compile(file: string): string {
  const known = compiledSources.get(file);
  if (known !== undefined) {
    return known;
  }
  const {outputText} = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  });
  compiledSources.set(file, outputText);
  return outputText;
}

/** An animated value that remembers how it was built, so two equal style functions give equal results. */
class AnimatedStub {
  public readonly animated: unknown;

  constructor(value: unknown) {
    this.animated = value;
  }

  public interpolate(config: unknown): AnimatedStub {
    return new AnimatedStub({interpolate: this.animated, config});
  }

  public setValue(): void {}
}

function flattenStyle(style: unknown): unknown {
  if (Array.isArray(style)) {
    return style.reduce<Record<string, unknown>>(
      (result, item) => Object.assign(result, flattenStyle(item)),
      {},
    );
  }
  return style ?? undefined;
}

function createReactNativeStub(environment: StyleEnvironment): ModuleExports {
  const {platform, fontScale} = environment;
  const pixelRatio = platform === 'web' ? 2 : 3;
  const fill = {position: 'absolute', left: 0, right: 0, top: 0, bottom: 0};
  return {
    Platform: {
      OS: platform,
      isPad: false,
      isTV: false,
      select: (options: Record<string, unknown>) => {
        if (platform in options) {
          return options[platform];
        }
        return platform !== 'web' && 'native' in options
          ? options.native
          : options.default;
      },
    },
    PixelRatio: {
      get: () => pixelRatio,
      getFontScale: () => fontScale,
      roundToNearestPixel: (size: number) =>
        Math.round(size * pixelRatio) / pixelRatio,
    },
    StyleSheet: {
      create: (styles: unknown) => styles,
      flatten: flattenStyle,
      compose: (first: unknown, second: unknown) => [first, second],
      absoluteFill: fill,
      absoluteFillObject: fill,
      hairlineWidth:
        platform === 'web' ? 1 : Math.round(0.4 * pixelRatio) / pixelRatio,
    },
    Animated: {
      Value: AnimatedStub,
      multiply: (first: unknown, second: unknown) =>
        new AnimatedStub({multiply: [first, second]}),
      add: (first: unknown, second: unknown) =>
        new AnimatedStub({add: [first, second]}),
    },
    Dimensions: {
      get: () => ({width: 400, height: 800, scale: pixelRatio, fontScale}),
    },
  };
}

/** Stands in for a package the styles only touch by accident, through `CONST.ts` for example. */
function createPackageStub(): ModuleExports {
  // `__esModule` keeps the compiled default import from wrapping the stub a second time.
  // eslint-disable-next-line @typescript-eslint/naming-convention
  return {__esModule: true, default: {}};
}

class StyleLoader {
  public readonly environment: StyleEnvironment;

  /** Packages that were replaced by an empty stub. */
  public readonly stubbedPackages = new Set<string>();

  private readonly rootDir: string;

  private readonly aliases: Map<string, string>;

  private readonly extensions: string[];

  private readonly modules = new Map<string, LoadedModule>();

  private readonly packages = new Map<string, unknown>();

  private readonly requirePackage: NodeRequire;

  constructor(rootDir: string, environment: StyleEnvironment) {
    this.rootDir = path.resolve(rootDir);
    this.environment = environment;
    this.extensions = getExtensions(environment.platform);
    this.aliases = StyleLoader.readAliases(this.rootDir);
    this.requirePackage = createRequire(
      path.join(this.rootDir, 'package.json'),
    );
    this.packages.set('react-native', createReactNativeStub(environment));
  }

  private static readAliases(rootDir: string): Map<string, string> {
    const aliases = new Map(DEFAULT_ALIASES);
    const configFile = path.join(rootDir, 'tsconfig.json');
    if (fs.existsSync(configFile)) {
      const {config} = ts.readConfigFile(configFile, file =>
        fs.readFileSync(file, 'utf8'),
      ) as {config?: {compilerOptions?: {paths?: Record<string, string[]>}}};
      Object.entries(config?.compilerOptions?.paths ?? {}).forEach(
        ([alias, [target]]) => {
          if (alias.startsWith('@') && alias.endsWith('/*')) {
            aliases.set(alias.slice(0, -2), target.replace(/\/\*$/, ''));
          }
        },
      );
    }
    return aliases;
  }

  /** Loads a module by its path from the repo root, without an extension: `src/styles/index`. */
  public load(modulePath: string): ModuleExports {
    const file = this.findFile(path.join(this.rootDir, modulePath));
    if (!file) {
      throw new Error(`Found no file for ${modulePath} in ${this.rootDir}`);
    }
    return this.loadFile(file);
  }

  /** Loads the module an import in `importer` stands for. */
  public loadImport(specifier: string, importer: string): unknown {
    const file = this.resolve(specifier, importer);
    return file ? this.loadFile(file) : this.loadPackage(specifier);
  }

  /** The path an import points to, without extension, or undefined for a package. */
  public resolveBase(specifier: string, importer: string): string | undefined {
    const [scope, ...rest] = specifier.split('/');
    const alias = this.aliases.get(scope);
    if (alias !== undefined) {
      return path.join(this.rootDir, alias, ...rest);
    }
    return specifier.startsWith('.')
      ? path.resolve(path.dirname(importer), specifier)
      : undefined;
  }

  /** The file an import stands for on this platform, or undefined for a package. */
  public resolve(specifier: string, importer: string): string | undefined {
    const base = this.resolveBase(specifier, importer);
    if (!base) {
      return undefined;
    }
    const file = this.findFile(base);
    if (!file) {
      throw new Error(`Can't resolve ${specifier} from ${importer}`);
    }
    return file;
  }

  private findFile(base: string): string | undefined {
    if (path.extname(base) && fs.existsSync(base) && isFile(base)) {
      return base;
    }
    for (const candidate of [base, path.join(base, 'index')]) {
      for (const extension of this.extensions) {
        if (isFile(`${candidate}${extension}`)) {
          return `${candidate}${extension}`;
        }
      }
    }
    return undefined;
  }

  private loadPackage(specifier: string): unknown {
    if (!this.packages.has(specifier)) {
      if (REAL_PACKAGES.test(specifier)) {
        this.packages.set(specifier, this.requirePackage(specifier));
      } else {
        this.stubbedPackages.add(specifier);
        this.packages.set(specifier, createPackageStub());
      }
    }
    return this.packages.get(specifier);
  }

  private loadFile(file: string): ModuleExports {
    const known = this.modules.get(file);
    if (known) {
      return known.exports;
    }
    // Registered before it runs, so a circular import gets what is there so far, as in a bundle.
    const module: LoadedModule = {exports: {}};
    this.modules.set(file, module);
    if (file.endsWith('.json')) {
      module.exports = JSON.parse(
        fs.readFileSync(file, 'utf8'),
      ) as ModuleExports;
      return module.exports;
    }

    const {navigator} = this.environment;
    const run = vm.compileFunction(
      compile(file),
      [
        'exports',
        'require',
        'module',
        'window',
        'navigator',
        'document',
        '__DEV__',
      ],
      {filename: file},
    ) as (...args: unknown[]) => void;
    run(
      module.exports,
      (specifier: string) => this.loadImport(specifier, file),
      module,
      navigator ? {navigator} : undefined,
      navigator,
      undefined,
      false,
    );
    return module.exports;
  }
}

function isFile(file: string): boolean {
  return fs.statSync(file, {throwIfNoEntry: false})?.isFile() ?? false;
}

export default StyleLoader;
export {AnimatedStub, STYLE_ENVIRONMENTS, flattenStyle};
export type {ModuleExports, StyleEnvironment, StylePlatform};
