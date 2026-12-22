/**
 * Bun refuses a file that has both `import` and `module.exports`; Babel allows
 * it. This rewrites the plain import forms such files use as `require` calls,
 * which makes the whole file CommonJS.
 */
const DEFAULT_OF =
  "(loaded => (Object(loaded) === loaded && 'default' in loaded ? loaded.default : loaded))";

function importsToRequires(source: string): string {
  return source
    .replace(/^import type [\s\S]*?;$/gm, '')
    .replace(
      /^import (\{[^}]*\}) from (['"][^'"]+['"]);$/gm,
      (_, names: string, from: string) =>
        `const ${names.replace(/ as /g, ': ')} = require(${from});`,
    )
    .replace(
      /^import \* as (\w+) from (['"][^'"]+['"]);$/gm,
      'const $1 = require($2);',
    )
    .replace(
      /^import (\w+) from (['"][^'"]+['"]);$/gm,
      `const $1 = ${DEFAULT_OF}(require($2));`,
    );
}

export default importsToRequires;
