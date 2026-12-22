/**
 * The part of Bun's plugin API the test setup uses. Installing `bun-types`
 * would type all of it, but that package also replaces the global `require`
 * type, which breaks every `require<T>()` in the app.
 */
type Loaded = {contents: string; loader: 'js' | 'ts'};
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
};

/** Registers module resolution and loading rules for this process. */
function addPlugin(name: string, setup: (build: PluginBuilder) => void) {
  Bun.plugin({name, setup});
}

export default addPlugin;
