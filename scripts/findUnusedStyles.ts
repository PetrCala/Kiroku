#!/usr/bin/env bun
/**
 * Finds the keys of `src/styles/index.ts` that nothing in the app uses.
 *
 * Ported from Expensify's script of the same name. The names and the reading of `index.ts` are theirs. What differs is how a use is found:
 * theirs looks for the key's name anywhere in the source, this one asks the type checker what each access reads (see `utils/StyleUsage.ts`).
 * So a key can't hide behind a local style, a prop or a variable of the same name.
 *
 * It looks at top-level keys only. A group of styles such as `offlineFeedback` counts as used when any style in it is.
 */
import path from 'path';
import CLI from './utils/CLI';
import {
  error as logError,
  errorDetail as logErrorDetail,
  info as logInfo,
  success as logSuccess,
} from './utils/Logger';
import StyleUsage, {createStyleProgram} from './utils/StyleUsage';
import type {OpaqueUse, StyleEntity} from './utils/StyleUsage';

type StyleDefinition = {
  key: string;
  file: string;
  line: number;
  column: number;
  /** `unused`: nothing reads it. `testOnly`: only tests do. `deadChain`: only unused style code does, and `usedBy` names it. */
  reason: 'unused' | 'testOnly' | 'deadChain';
  usedBy: string[];
};

/** Keys that are kept even without a consumer. */
const UNUSED_STYLE_KEY_ALLOWLIST = new Set<string>([]);

const REASON_TITLES: Record<StyleDefinition['reason'], string> = {
  unused: 'Used by nothing',
  testOnly: 'Used only by tests',
  deadChain: 'Used only by style code that is unused itself',
};

class ComprehensiveStylesFinder {
  private readonly rootDir: string;

  private usage: StyleUsage | undefined;

  constructor(rootDir: string) {
    this.rootDir = rootDir;
  }

  /**
   * Checks that src/styles/index.ts was read as expected. Returns an error message when the root style function (the `export default` of the
   * file) is not found, when a function it spreads has no matching declaration or yields no definitions, when a root that spreads nothing
   * yields none itself, or when the root has no usable type, so the check cannot pass blind after a refactor of that file. Returns undefined
   * when the structure is fine.
   */
  public getIndexStructureProblem(): string | undefined {
    const structureMismatch =
      'The script no longer matches the structure of that file.';
    const usage = this.getUsage();
    const {rootName, spreadFunctionNames, objects} = usage.indexStructure;
    if (!rootName) {
      return `Found no \`export default\` style function in src/styles/index.ts. ${structureMismatch}`;
    }

    const countKeys = (functionName: string) =>
      objects
        .get(functionName)
        ?.properties.filter(property => property.name !== undefined).length ??
      0;

    // The root usually only spreads the other style functions, so it may yield nothing itself. Without any spread it must hold the definitions.
    const functionNames =
      spreadFunctionNames.length === 0 ? [rootName] : spreadFunctionNames;
    const emptyFunction = functionNames.find(name => countKeys(name) === 0);
    if (emptyFunction) {
      return `Read 0 style definitions from ${emptyFunction} in src/styles/index.ts. ${structureMismatch}`;
    }

    const untypedKeys = usage
      .getEntities('style')
      .filter(({name}) => !usage.isTyped('index', name))
      .map(({name}) => name);
    if (untypedKeys.length > 0) {
      return `The type of ${rootName}() in src/styles/index.ts lacks ${untypedKeys.length} of its keys (${untypedKeys.slice(0, 3).join(', ')}). Is node_modules installed?`;
    }

    return undefined;
  }

  public getDefinitionCount(): number {
    return this.getUsage().getEntities('style').length;
  }

  public findUnusedStyles(): StyleDefinition[] {
    const usage = this.getUsage();
    return usage
      .getEntities('style')
      .filter(
        entity =>
          !UNUSED_STYLE_KEY_ALLOWLIST.has(entity.name) &&
          usage.getStatus(entity) !== 'used',
      )
      .map(entity => this.toDefinition(entity, usage))
      .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  }

  /** Places that read the styles in a way no single key can be told from, such as `styles[name]` with any string. A key may be used there. */
  public findOpaqueUses(): OpaqueUse[] {
    return this.getUsage().opaqueUses.filter(({object}) => object === 'index');
  }

  private toDefinition(
    entity: StyleEntity,
    usage: StyleUsage,
  ): StyleDefinition {
    const status = usage.getStatus(entity);
    let reason: StyleDefinition['reason'] = 'unused';
    if (status === 'test') {
      reason = 'testOnly';
    } else if (status === 'chain') {
      reason = 'deadChain';
    }
    return {
      key: entity.name,
      file: entity.file,
      line: entity.line,
      column: entity.column,
      reason,
      usedBy: [
        ...new Set(
          entity.references.map(({from, file}) => (from ? from.name : file)),
        ),
      ].sort(),
    };
  }

  private getUsage(): StyleUsage {
    this.usage ??= new StyleUsage(createStyleProgram(this.rootDir));
    return this.usage;
  }
}

function main() {
  const cli = new CLI({
    namedArgs: {
      root: {
        description: 'Checkout to look at',
        default: process.cwd(),
        parse: (value: string) => path.resolve(value),
      },
    },
  });

  const finder = new ComprehensiveStylesFinder(cli.namedArgs.root);
  logInfo('Reading the style system and every file that uses it...');
  const unusedStyles = finder.findUnusedStyles();

  const indexStructureProblem = finder.getIndexStructureProblem();
  if (indexStructureProblem) {
    logError(indexStructureProblem);
    process.exit(1);
  }

  if (unusedStyles.length === 0) {
    logSuccess(
      `No unused styles found among ${finder.getDefinitionCount()} top-level keys.`,
    );
    return;
  }

  logError(
    `Found ${unusedStyles.length} unused styles among ${finder.getDefinitionCount()} top-level keys.`,
  );
  Object.entries(REASON_TITLES).forEach(([reason, title]) => {
    const styles = unusedStyles.filter(style => style.reason === reason);
    if (styles.length === 0) {
      return;
    }
    console.log(`\n${title}:`);
    styles.forEach(({key, file, line, column, usedBy}) => {
      const users = usedBy.length > 0 ? ` (${usedBy.join(', ')})` : '';
      logErrorDetail(`${key} ${file}:${line}:${column}${users}`);
    });
  });

  const opaqueUses = finder.findOpaqueUses();
  if (opaqueUses.length > 0) {
    console.log(
      '\nBefore deleting a key, check these places. They read the styles in a way this script cannot follow:',
    );
    opaqueUses.forEach(({file, line, text, reason}) =>
      logErrorDetail(`${file}:${line} ${text} (${reason})`),
    );
  }
  process.exit(1);
}

if (require.main === module) {
  main();
}

export {ComprehensiveStylesFinder};
export type {StyleDefinition};
