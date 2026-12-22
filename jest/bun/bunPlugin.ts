import {ROOT} from './paths';

/**
 * The part of Bun's own API the test setup uses. Installing `bun-types`
 * would type all of it, but that package also replaces the global `require`
 * type, which breaks every `require<T>()` in the app.
 */
type Loaded =
  | {contents: string; loader: 'js' | 'ts'}
  | {exports: Record<string, unknown>; loader: 'object'};
type PluginBuilder = {
  onResolve: (
    options: {filter: RegExp},
    callback: (args: {
      path: string;
      importer?: string;
    }) => {path: string} | undefined,
  ) => void;
  onLoad: (
    options: {filter: RegExp},
    callback: (args: {path: string}) => Loaded | undefined,
  ) => void;
};

declare const Bun: {
  plugin: (options: {
    name: string;
    setup: (build: PluginBuilder) => void;
  }) => void;
  resolveSync: (specifier: string, parent: string) => string;
};

/** By file: modules an `import` gets as they are, instead of a new copy. */
const kept = new Map<string, unknown>();
const KEPT = Symbol.for('kiroku.keptModules');
Reflect.set(globalThis, KEPT, kept);

function loadKept(file: string): Loaded | undefined {
  if (!kept.has(file)) {
    return undefined;
  }
  const exports = kept.get(file);
  return Object.prototype.toString.call(exports) === '[object Module]'
    ? {exports: exports as Record<string, unknown>, loader: 'object'}
    : {
        contents: `module.exports = globalThis[Symbol.for('${KEPT.description}')].get(${JSON.stringify(file)});`,
        loader: 'js',
      };
}

/** Registers module resolution and loading rules for this process. */
function addPlugin(name: string, setup: (build: PluginBuilder) => void) {
  Bun.plugin({
    name,
    setup: build =>
      setup({
        onResolve: (options, callback) => build.onResolve(options, callback),
        // The first plugin that returns something wins, so each one has to
        // look for a kept module before it reads the file.
        onLoad: (options, callback) =>
          build.onLoad(options, args => loadKept(args.path) ?? callback(args)),
      }),
  });
}

let isKeeping = false;

/** Replaces the kept modules. Bun has no way to put an ES module back itself. */
function keepModules(modules: Map<string, unknown>) {
  kept.clear();
  modules.forEach((exports, file) => kept.set(file, exports));
  if (kept.size > 0 && !isKeeping) {
    isKeeping = true;
    addPlugin('kiroku-kept-modules', build =>
      build.onLoad({filter: /./}, () => undefined),
    );
  }
}

/** The file an `import` of a package gets. */
function resolveImport(specifier: string): string {
  return Bun.resolveSync(specifier, ROOT);
}

export {addPlugin, keepModules, resolveImport};
