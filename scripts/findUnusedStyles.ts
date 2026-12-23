#!/usr/bin/env bun
/* eslint-disable no-bitwise -- the TypeScript API keeps its flags in bit masks */
/**
 * Finds the keys of `src/styles/index.ts` that nothing in the app uses.
 *
 * Ported from Expensify's script of the same name. The names and the reading of `index.ts` are theirs. What differs is how a use is found:
 * theirs looks for the key's name anywhere in the source, this one asks the type checker what each access reads. So a key can't hide behind a
 * local style, a prop or a variable of the same name, while `Pick<ThemeStyles, 'link'>`, destructuring and `styles[isOn ? 'a' : 'b']` all count.
 *
 * Three kinds of things get tracked as entities: the keys, the members of `StyleUtils`, and the top-level declarations of the style files. A
 * use inside the style files belongs to the entity it stands in, so a key that only an unused function reads is unused too.
 *
 * It looks at top-level keys only. A group of styles such as `offlineFeedback` counts as used when any style in it is.
 */
import fs from 'fs';
import {globSync} from 'glob';
import path from 'path';
import ts from 'typescript';
import CLI from './utils/CLI';
import {
  error as logError,
  errorDetail as logErrorDetail,
  info as logInfo,
  success as logSuccess,
} from './utils/Logger';

type StyleDefinition = {
  key: string;
  file: string;
  line: number;
  column: number;
  /** `unused`: nothing reads it. `testOnly`: only tests do. `deadChain`: only unused style code does, and `usedBy` names it. */
  reason: 'unused' | 'testOnly' | 'deadChain';
  usedBy: string[];
};

type EntityKind = 'style' | 'styleUtil' | 'declaration';

type Reference = {
  file: string;
  source: 'app' | 'test' | 'styles';
  /** The entity whose definition holds the reference. Only for references inside the style files. */
  from?: Entity;
  /** A mention in a type, such as `Pick<ThemeStyles, 'link'>`. It reads no value. */
  isTypeOnly: boolean;
};

type Entity = {
  kind: EntityKind;
  name: string;
  /** The first place that defines it. */
  node: ts.Node;
  references: Reference[];
};

/** A place that reads the styles in a way no single key can be told from. */
type OpaqueUse = {file: string; line: number; text: string; reason: string};

/** `styles` or `StyleUtils`. A member without an entity is a helper class, which this script doesn't track. */
type StyleObject = {
  name: 'styles' | 'StyleUtils';
  members: Map<string, Entity | undefined>;
};

type StyleFunction =
  ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration;

type IndexStructure = {
  rootName?: string;
  /** Functions the root spreads (`...staticStyles(theme)`), in order. */
  spreadFunctionNames: string[];
  /** The object literals that hold the keys, by the name of their function. */
  objects: Map<string, ts.ObjectLiteralExpression>;
};

/** Keys that are kept even without a consumer. */
const UNUSED_STYLE_KEY_ALLOWLIST = new Set<string>([]);

const REASON_TITLES: Record<StyleDefinition['reason'], string> = {
  unused: 'Used by nothing',
  testOnly: 'Used only by tests',
  deadChain: 'Used only by style code that is unused itself',
};

const STYLES_DIR = 'src/styles/';
const INDEX_FILE = 'src/styles/index.ts';
const STYLE_UTILS_FILE = 'src/styles/utils/index.ts';

const SOURCE_FILES = [
  'index*.js',
  'src/**/*.{ts,tsx,js,jsx}',
  '__tests__/**/*.{ts,tsx,js,jsx}',
  '__mocks__/**/*.{ts,tsx,js,jsx}',
  'jest/**/*.{ts,tsx,js,jsx}',
];
const TEST_FILE =
  /(^|\/)(__tests__|__mocks__)\/|^jest\/|\.(test|spec|stories)\.[jt]sx?$/;

/** Names that `styles` and `StyleUtils` go by. Only used to decide where to ask the checker for a type. */
const STYLE_OBJECT_NAME = /style|theme/i;

/**
 * Packages whose types a style object can pass through. The others are left out, which more than halves the memory: a value from one of them
 * is typed `any`.
 */
const TYPED_PACKAGES = /^(react|react-native|type-fest)(\/|$)/;

/** What can stand around `styles` without using it as a whole: `styles.a`, `const other = styles`, `if (styles)` and the like. */
const SEEN_ELSEWHERE = [
  ts.isPropertyAccessExpression,
  ts.isElementAccessExpression,
  ts.isVariableDeclaration,
  ts.isBinaryExpression,
  ts.isPrefixUnaryExpression,
  ts.isIfStatement,
  ts.isTypeOfExpression,
];

/** Creates a type-checked program from a checkout. Types are only computed for the nodes that get asked about. */
function createProgram(root: string): {
  program: ts.Program;
  files: ts.SourceFile[];
} {
  const configFile = path.join(root, 'tsconfig.json');
  const {options: ownOptions} = ts.parseJsonConfigFileContent(
    ts.readConfigFile(configFile, file => fs.readFileSync(file, 'utf8')).config,
    // The file list of the config isn't used, so it isn't collected from disk either.
    {...ts.sys, readDirectory: () => []},
    root,
  );
  const options: ts.CompilerOptions = {
    ...ownOptions,
    allowJs: true,
    checkJs: false,
    composite: false,
    incremental: false,
    noEmit: true,
    skipLibCheck: true,
    strict: true,
    tsBuildInfoFile: undefined,
    lib: ['lib.esnext.d.ts'],
    types: [],
  };
  const host = ts.createCompilerHost(options, true);
  host.jsDocParsingMode = ts.JSDocParsingMode.ParseNone;
  const cache = ts.createModuleResolutionCache(root, name => name, options);
  const aliases = Object.keys(options.paths ?? {})
    .filter(alias => alias !== '*')
    .map(alias => alias.replace(/\*$/, ''));
  host.resolveModuleNameLiterals = (literals, importer, redirect) =>
    literals.map(({text}) => {
      const isTyped =
        text.startsWith('.') ||
        aliases.some(alias => text.startsWith(alias)) ||
        TYPED_PACKAGES.test(text) ||
        (importer.includes('/node_modules/') && !text.startsWith('node:'));
      return isTyped
        ? ts.resolveModuleName(text, importer, options, host, cache, redirect)
        : {resolvedModule: undefined};
    });
  const rootNames = globSync(SOURCE_FILES, {cwd: root, nodir: true})
    .sort()
    .map(file => path.join(root, file));
  const program = ts.createProgram({rootNames, options, host});
  const own = new Set(rootNames.map(file => path.normalize(file)));
  return {
    program,
    files: program
      .getSourceFiles()
      .filter(file => own.has(path.normalize(file.fileName))),
  };
}

/** Takes the wrappers off an expression: parentheses, `as`, `satisfies`, `!` and type assertions. */
function unwrap(node: ts.Expression): ts.Expression {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isTypeAssertionExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

/**
 * Unwraps a function body down to the style object: `({...})`, `{...} satisfies T`, a call whose first argument is the object
 * (`StyleSheet.create({...})`), or a block body that returns one of these (the last top-level `return` counts).
 */
function getStyleObject(
  body: ts.ConciseBody | undefined,
): ts.ObjectLiteralExpression | undefined {
  let current: ts.Node | undefined = body;
  while (current) {
    if (ts.isBlock(current)) {
      current = [...current.statements]
        .reverse()
        .find(ts.isReturnStatement)?.expression;
    } else if (ts.isCallExpression(current)) {
      current = current.arguments.at(0);
    } else {
      const inner = unwrap(current as ts.Expression);
      if (inner === current) {
        return ts.isObjectLiteralExpression(current) ? current : undefined;
      }
      current = inner;
    }
  }
  return undefined;
}

function getPropertyName({
  name,
}: ts.ObjectLiteralElementLike): string | undefined {
  return name &&
    (ts.isIdentifier(name) ||
      ts.isStringLiteral(name) ||
      ts.isNumericLiteral(name))
    ? name.text
    : undefined;
}

function isStyleFunction(node: ts.Node | undefined): node is StyleFunction {
  return (
    !!node &&
    (ts.isArrowFunction(node) ||
      ts.isFunctionExpression(node) ||
      ts.isFunctionDeclaration(node))
  );
}

/** The constants, functions and types a top-level statement declares. */
function getDeclarations(
  statement: ts.Statement,
): Array<{name: string; node: ts.Node; value?: ts.Node}> {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap(node =>
      ts.isIdentifier(node.name)
        ? [
            {
              name: node.name.text,
              node,
              value: node.initializer && unwrap(node.initializer),
            },
          ]
        : [],
    );
  }
  return (ts.isFunctionDeclaration(statement) ||
    ts.isTypeAliasDeclaration(statement) ||
    ts.isInterfaceDeclaration(statement)) &&
    statement.name
    ? [{name: statement.name.text, node: statement, value: statement}]
    : [];
}

/** The function a file declares under that name, or its default export if no name is given (`const x = ...; export default x`). */
function findFunction(
  sourceFile: ts.SourceFile | undefined,
  name = getDefaultExportName(sourceFile),
): StyleFunction | undefined {
  return sourceFile?.statements
    .flatMap(getDeclarations)
    .filter(declaration => declaration.name === name)
    .map(({value}) => value)
    .find(isStyleFunction);
}

function getDefaultExportName(
  sourceFile: ts.SourceFile | undefined,
): string | undefined {
  const expression = sourceFile?.statements.find(
    ts.isExportAssignment,
  )?.expression;
  return expression && ts.isIdentifier(expression)
    ? expression.text
    : undefined;
}

/**
 * Reads the shape of `src/styles/index.ts` without knowing any function names. The root is the identifier in `export default <root>`, and the
 * keys are in the root's own object and in that of every function it spreads. So one `styles(theme)` function works, and so does a root that
 * spreads `staticStyles`, `dynamicStyles` and `plainStyles`.
 */
function readIndexStructure(
  sourceFile: ts.SourceFile | undefined,
): IndexStructure {
  const objects: IndexStructure['objects'] = new Map();
  const root = findFunction(sourceFile);
  const rootName = root && getDefaultExportName(sourceFile);
  const rootObject = getStyleObject(root?.body);
  if (!rootName || !rootObject) {
    return {rootName, spreadFunctionNames: [], objects};
  }
  objects.set(rootName, rootObject);
  const spreadFunctionNames = rootObject.properties.flatMap(property =>
    ts.isSpreadAssignment(property) &&
    ts.isCallExpression(property.expression) &&
    ts.isIdentifier(property.expression.expression)
      ? [property.expression.expression.text]
      : [],
  );
  spreadFunctionNames.forEach(name => {
    const object = getStyleObject(findFunction(sourceFile, name)?.body);
    if (object) {
      objects.set(name, object);
    }
  });
  return {rootName, spreadFunctionNames, objects};
}

/** `cursor/index.native.ts` and its siblings all make up the module `cursor`. */
function getModuleName(file: string): string {
  return file
    .replace(/(\.(native|ios|android|web|website))?\.[jt]sx?$/, '')
    .replace(/\/index$/, '');
}

function isHookDependency(node: ts.Node): boolean {
  const list = node.parent;
  return (
    ts.isArrayLiteralExpression(list) &&
    ts.isCallExpression(list.parent) &&
    list.parent.arguments.length > 1 &&
    list.parent.arguments.at(-1) === list &&
    /(^|\.)use[A-Z]\w*$/.test(list.parent.expression.getText())
  );
}

/** Whether an identifier reads a value or a type, and isn't the name of a declaration, a property or an export. */
function isUse(node: ts.Identifier): boolean {
  const {parent} = node;
  if (ts.isPropertyAccessExpression(parent)) {
    return parent.name !== node;
  }
  if (ts.isExportSpecifier(parent) || ts.isJsxAttribute(parent)) {
    return false;
  }
  if (ts.isShorthandPropertyAssignment(parent)) {
    return true;
  }
  if (ts.isQualifiedName(parent)) {
    return parent.left === node;
  }
  return !('name' in parent && parent.name === node);
}

class ComprehensiveStylesFinder {
  private readonly rootDir: string;

  private readonly checker: ts.TypeChecker;

  private readonly sourceFiles: ts.SourceFile[];

  private readonly indexStructure: IndexStructure;

  private readonly entities = new Map<string, Entity>();

  private readonly byDeclaration = new Map<ts.Node, Entity>();

  private readonly styleObjects = new Map<ts.Type, StyleObject>();

  /** Names of keys and of members of `StyleUtils`. Only an access with one of these is worth asking the checker about. */
  private readonly memberNames = new Set<string>();

  private readonly opaqueUses: Array<OpaqueUse & {object: string}> = [];

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
    const {program, files} = createProgram(this.rootDir);
    this.checker = program.getTypeChecker();
    this.sourceFiles = files;
    this.indexStructure = readIndexStructure(this.findFile(INDEX_FILE));

    this.registerStyles();
    this.registerStyleUtils();
    this.registerDeclarations();
    this.sourceFiles.forEach(file => this.collectReferences(file));
    this.creditStringKeys();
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
    const {rootName, spreadFunctionNames, objects} = this.indexStructure;
    if (!rootName) {
      return `Found no \`export default\` style function in src/styles/index.ts. ${structureMismatch}`;
    }

    // The root usually only spreads the other style functions, so it may yield nothing itself. Without any spread it must hold the definitions.
    const functionNames =
      spreadFunctionNames.length === 0 ? [rootName] : spreadFunctionNames;
    const emptyFunction = functionNames.find(
      name =>
        !objects
          .get(name)
          ?.properties.some(
            property => getPropertyName(property) !== undefined,
          ),
    );
    if (emptyFunction) {
      return `Read 0 style definitions from ${emptyFunction} in src/styles/index.ts. ${structureMismatch}`;
    }

    const typedKeys = [...this.styleObjects.values()].find(
      ({name}) => name === 'styles',
    )?.members;
    const untypedKeys = this.getStyles()
      .map(({name}) => name)
      .filter(name => !typedKeys?.has(name));
    if (untypedKeys.length > 0) {
      return `The type of ${rootName}() in src/styles/index.ts lacks ${untypedKeys.length} of its keys (${untypedKeys.slice(0, 3).join(', ')}). Is node_modules installed?`;
    }

    return undefined;
  }

  public getDefinitionCount(): number {
    return this.getStyles().length;
  }

  public findUnusedStyles(): StyleDefinition[] {
    const usedByApp = this.getReached('app');
    const usedByTests = this.getReached('test');
    return this.getStyles()
      .filter(
        style =>
          !usedByApp.has(style) && !UNUSED_STYLE_KEY_ALLOWLIST.has(style.name),
      )
      .map(style => {
        const {node, references} = style;
        const sourceFile = node.getSourceFile();
        const {line, character} = sourceFile.getLineAndCharacterOfPosition(
          node.getStart(sourceFile),
        );
        let reason: StyleDefinition['reason'] = 'unused';
        if (usedByTests.has(style)) {
          reason = 'testOnly';
        } else if (references.some(({isTypeOnly}) => !isTypeOnly)) {
          reason = 'deadChain';
        }
        return {
          key: style.name,
          file: this.getPath(sourceFile),
          line: line + 1,
          column: character + 1,
          reason,
          usedBy: [
            ...new Set(references.map(({from, file}) => from?.name ?? file)),
          ].sort(),
        };
      })
      .sort((a, b) => a.line - b.line);
  }

  /** Places that read the styles in a way no single key can be told from, such as `styles[name]` with any string. A key may be used there. */
  public findOpaqueUses(): OpaqueUse[] {
    return this.opaqueUses.filter(({object}) => object === 'styles');
  }

  private getStyles(): Entity[] {
    return [...this.entities.values()].filter(({kind}) => kind === 'style');
  }

  /** Everything the app or the tests use, directly or through other style code. */
  private getReached(source: 'app' | 'test'): Set<Entity> {
    const reached = new Set<Entity>();
    const isReached = (entity: Entity) =>
      entity.references.some(reference => {
        // A type can mention a style without anything reading it. Only declarations, which include types, live on such a mention.
        if (reference.isTypeOnly && entity.kind !== 'declaration') {
          return false;
        }
        if (reference.source !== 'styles') {
          return reference.source === source;
        }
        // A reference in a style file outside any declaration runs when the file loads.
        return reference.from ? reached.has(reference.from) : source === 'app';
      });
    let size;
    do {
      size = reached.size;
      this.entities.forEach(entity => {
        if (!reached.has(entity) && isReached(entity)) {
          reached.add(entity);
        }
      });
    } while (reached.size > size);
    return reached;
  }

  /** The checkout's path of a source file, with forward slashes. */
  private getPath(sourceFile: ts.SourceFile): string {
    return path
      .relative(this.rootDir, sourceFile.fileName)
      .split(path.sep)
      .join('/');
  }

  private findFile(name: string): ts.SourceFile | undefined {
    return this.sourceFiles.find(file => this.getPath(file) === name);
  }

  private getStyleFiles(folder: string): ts.SourceFile[] {
    return this.sourceFiles.filter(file => {
      const name = this.getPath(file);
      return name.startsWith(folder) && !TEST_FILE.test(name);
    });
  }

  private register(
    kind: EntityKind,
    id: string,
    name: string,
    node: ts.Node,
  ): void {
    const entity = this.entities.get(`${kind}:${id}`) ?? {
      kind,
      name,
      node,
      references: [],
    };
    this.entities.set(`${kind}:${id}`, entity);
    this.byDeclaration.set(node, entity);
    if (kind !== 'declaration') {
      this.memberNames.add(name);
    }
  }

  /** Remembers what each property of the type of `styles` or `StyleUtils` is. */
  private registerObject(
    name: StyleObject['name'],
    kind: EntityKind,
    type: ts.Type | undefined,
  ) {
    if (!type || type.flags & ts.TypeFlags.Any) {
      return;
    }
    const members: StyleObject['members'] = new Map();
    this.checker.getPropertiesOfType(type).forEach(symbol => {
      const key = symbol.getName();
      members.set(
        key,
        this.findBySymbol(symbol) ?? this.entities.get(`${kind}:${key}`),
      );
    });
    this.styleObjects.set(type, {name, members});
  }

  private getReturnType(
    styleFunction: StyleFunction | undefined,
  ): ts.Type | undefined {
    return (
      styleFunction &&
      this.checker
        .getTypeAtLocation(styleFunction)
        .getCallSignatures()
        .at(0)
        ?.getReturnType()
    );
  }

  private registerStyles() {
    this.indexStructure.objects.forEach(object =>
      object.properties.forEach(property => {
        const name = getPropertyName(property);
        if (name !== undefined) {
          this.register('style', name, name, property);
        }
      }),
    );
    const root = findFunction(this.findFile(INDEX_FILE));
    this.registerObject('styles', 'style', this.getReturnType(root));
  }

  private registerStyleUtils() {
    const type = this.getReturnType(
      findFunction(this.findFile(STYLE_UTILS_FILE)),
    );
    if (!type) {
      return;
    }
    this.checker.getPropertiesOfType(type).forEach(symbol => {
      const name = symbol.getName();
      symbol.declarations?.forEach(declaration =>
        this.register('styleUtil', name, name, declaration),
      );
    });
    // A generator declares its members in a type. The code behind them is in the object it returns.
    this.getStyleFiles(`${STYLES_DIR}utils/generators/`).forEach(file =>
      getStyleObject(findFunction(file)?.body)?.properties.forEach(property => {
        const name = getPropertyName(property);
        if (name !== undefined && this.entities.has(`styleUtil:${name}`)) {
          this.register('styleUtil', name, name, property);
        }
      }),
    );
    this.registerObject('StyleUtils', 'styleUtil', type);
  }

  /** Everything at the top level of the style files: constants, functions and types. */
  private registerDeclarations() {
    this.getStyleFiles(STYLES_DIR).forEach(sourceFile => {
      const module = getModuleName(this.getPath(sourceFile));
      const defaultName = getDefaultExportName(sourceFile);
      sourceFile.statements.forEach(statement => {
        getDeclarations(statement).forEach(({name, node}) =>
          // Platform siblings can name the constant they export differently, so the default export goes by `default` in all of them.
          this.register(
            'declaration',
            `${module}#${name === defaultName ? 'default' : name}`,
            name,
            node,
          ),
        );
        if (ts.isExportAssignment(statement) && defaultName === undefined) {
          this.register(
            'declaration',
            `${module}#default`,
            'default',
            statement,
          );
        }
      });
    });
  }

  private findBySymbol(symbol: ts.Symbol | undefined): Entity | undefined {
    return symbol?.declarations
      ?.map(declaration => this.byDeclaration.get(declaration))
      .find(Boolean);
  }

  /** The entity a name stands for, followed through imports. */
  private findDeclaration(node: ts.ModuleExportName): Entity | undefined {
    const symbol = ts.isShorthandPropertyAssignment(node.parent)
      ? this.checker.getShorthandAssignmentValueSymbol(node.parent)
      : this.checker.getSymbolAtLocation(node);
    return this.findBySymbol(
      symbol && symbol.flags & ts.SymbolFlags.Alias
        ? this.checker.getAliasedSymbol(symbol)
        : symbol,
    );
  }

  /** The single types behind a union, an intersection, an optional value or a type parameter. */
  private getParts(type: ts.Type): ts.Type[] {
    const constraint =
      type.flags & ts.TypeFlags.TypeParameter
        ? this.checker.getBaseConstraintOfType(type)
        : undefined;
    const base = constraint ?? type;
    return base.isUnionOrIntersection()
      ? base.types.flatMap(part => this.getParts(part))
      : [base];
  }

  private getStringKeys(type: ts.Type): string[] {
    return this.getParts(type).flatMap(part =>
      part.isStringLiteral() ? [part.value] : [],
    );
  }

  private findObject(type: ts.Type): StyleObject | undefined {
    return this.getParts(type)
      .map(part => this.styleObjects.get(part))
      .find(Boolean);
  }

  /** What a value's member of that name is. */
  private findMember(value: ts.Node, name: string): Entity | undefined {
    if (!this.memberNames.has(name)) {
      return undefined;
    }
    const type = this.checker.getTypeAtLocation(value);
    return (
      this.findObject(type)?.members.get(name) ??
      this.findBySymbol(this.checker.getPropertyOfType(type, name))
    );
  }

  /** Walks one file and adds a reference to every entity it reads. */
  private collectReferences(sourceFile: ts.SourceFile) {
    const file = this.getPath(sourceFile);
    let source: Reference['source'] = 'app';
    if (TEST_FILE.test(file)) {
      source = 'test';
    } else if (file.startsWith(STYLES_DIR)) {
      source = 'styles';
    }

    // Names in this file that stand for a declaration in the style files.
    const localNames = new Set(
      source === 'styles'
        ? sourceFile.statements.flatMap(getDeclarations).map(({name}) => name)
        : [],
    );

    const visit = (
      node: ts.Node,
      outerContainer: Entity | undefined,
      isInType: boolean,
    ) => {
      const container =
        source === 'styles'
          ? (this.byDeclaration.get(node) ?? outerContainer)
          : undefined;
      const isType =
        isInType ||
        (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node));
      const add = (entity: Entity | undefined, isTypeOnly = isType) => {
        if (entity && entity !== container) {
          entity.references.push({file, source, from: container, isTypeOnly});
        }
      };
      const addToType = (entity: Entity | undefined) => add(entity, true);

      if (ts.isImportDeclaration(node)) {
        // An import counts where the name is used.
        this.getImportedNames(node).forEach(name => localNames.add(name));
        return;
      }
      if (ts.isExportDeclaration(node)) {
        // Only a re-export (`export {x} from './y'`) is a use.
        if (
          node.moduleSpecifier &&
          node.exportClause &&
          ts.isNamedExports(node.exportClause)
        ) {
          node.exportClause.elements.forEach(({name}) =>
            add(this.findDeclaration(name), node.isTypeOnly),
          );
        }
        return;
      }
      if (ts.isExportAssignment(node) && ts.isIdentifier(node.expression)) {
        return;
      }

      if (ts.isPropertyAccessExpression(node)) {
        add(this.findMember(node.expression, node.name.text));
      } else if (ts.isElementAccessExpression(node)) {
        this.readComputedAccess(node).forEach(entity => add(entity));
      } else if (ts.isObjectBindingPattern(node)) {
        this.readDestructuring(node).forEach(entity => add(entity));
      } else if (ts.isIndexedAccessTypeNode(node)) {
        this.readTypeKeys(node.objectType, node.indexType).forEach(addToType);
      } else if (ts.isTypeReferenceNode(node) && node.typeArguments?.[1]) {
        const [object, keys] = node.typeArguments;
        this.readTypeKeys(object, keys).forEach(addToType);
      } else if (ts.isIdentifier(node)) {
        if (localNames.has(node.text) && isUse(node)) {
          add(this.findDeclaration(node));
        }
        if (!isType && STYLE_OBJECT_NAME.test(node.text)) {
          this.readWholeObject(node).forEach(entity => add(entity, false));
        }
      }
      ts.forEachChild(node, child => visit(child, container, isType));
    };
    visit(sourceFile, undefined, false);
  }

  /** The names an import brings in from the style files. */
  private getImportedNames(node: ts.ImportDeclaration): string[] {
    const target = this.checker.getSymbolAtLocation(
      node.moduleSpecifier,
    )?.valueDeclaration;
    if (
      !target ||
      !ts.isSourceFile(target) ||
      !this.getPath(target).startsWith(STYLES_DIR)
    ) {
      return [];
    }
    const {name, namedBindings} = node.importClause ?? {};
    const bindings =
      namedBindings && ts.isNamedImports(namedBindings)
        ? namedBindings.elements.map(element => element.name)
        : [namedBindings?.name];
    return [name, ...bindings].flatMap(local => (local ? [local.text] : []));
  }

  /** `styles['a']`, and `styles[key]` where the type of `key` says which keys it can be. */
  private readComputedAccess(
    node: ts.ElementAccessExpression,
  ): Array<Entity | undefined> {
    const keyType = this.checker.getTypeAtLocation(node.argumentExpression);
    const keys = this.getStringKeys(keyType);
    const object = this.findObject(
      this.checker.getTypeAtLocation(node.expression),
    );
    if (
      object &&
      (keys.length < this.getParts(keyType).length ||
        keys.length === object.members.size)
    ) {
      this.addOpaqueUse(node, object, 'computed key of any name');
      return [];
    }
    return keys.map(key => this.findMember(node.expression, key));
  }

  private readDestructuring(
    node: ts.ObjectBindingPattern,
  ): Array<Entity | undefined> {
    return node.elements.map(element => {
      if (element.dotDotDotToken) {
        const object = this.findObject(this.checker.getTypeAtLocation(node));
        if (object) {
          this.addOpaqueUse(element, object, 'rest of a destructuring');
        }
        return undefined;
      }
      const name = element.propertyName ?? element.name;
      return ts.isIdentifier(name) || ts.isStringLiteral(name)
        ? this.findMember(node, name.text)
        : undefined;
    });
  }

  /** `ThemeStyles['a']`, `Pick<ThemeStyles, 'a' | 'b'>` and `Omit<...>`. */
  private readTypeKeys(
    objectNode: ts.TypeNode,
    keyNode: ts.TypeNode,
  ): Array<Entity | undefined> {
    const object = this.findObject(
      this.checker.getTypeFromTypeNode(objectNode),
    );
    const keys = object
      ? this.getStringKeys(this.checker.getTypeFromTypeNode(keyNode))
      : [];
    return keys.length === object?.members.size
      ? []
      : keys.map(key => object?.members.get(key));
  }

  /**
   * `styles` or `StyleUtils` used as a whole: passed to a function, spread, or listed. Where it goes into a value of the same type, the
   * accesses there are seen anyway. Where it goes into a type of its own (`{link: TextStyle}`), the keys of that type are read. Anything else
   * is opaque.
   */
  private readWholeObject(node: ts.Identifier): Array<Entity | undefined> {
    const access = node.parent;
    if (
      ts.isPropertyAccessExpression(access)
        ? access.name !== node
        : !isUse(node)
    ) {
      return [];
    }
    let expression: ts.Expression = ts.isPropertyAccessExpression(access)
      ? access
      : node;
    while (
      ts.isParenthesizedExpression(expression.parent) ||
      ts.isNonNullExpression(expression.parent)
    ) {
      expression = expression.parent;
    }
    const {parent} = expression;
    if (
      SEEN_ELSEWHERE.some(isKind => isKind(parent)) ||
      isHookDependency(expression)
    ) {
      return [];
    }
    const object = this.findObject(this.checker.getTypeAtLocation(expression));
    if (!object) {
      return [];
    }
    if (
      ts.isSpreadAssignment(parent) ||
      ts.isSpreadElement(parent) ||
      ts.isJsxSpreadAttribute(parent)
    ) {
      this.addOpaqueUse(parent, object, 'spread');
      return [];
    }
    const contextual = this.checker.getContextualType(expression);
    if (!contextual) {
      // `{theme, styles}` and `return styles` hand the object on under its own type.
      const isHandedOn = [
        ts.isReturnStatement,
        ts.isArrowFunction,
        ts.isPropertyAssignment,
        ts.isShorthandPropertyAssignment,
      ].some(isKind => isKind(parent));
      if (!isHandedOn) {
        this.addOpaqueUse(parent, object, 'unknown context');
      }
      return [];
    }
    if (this.findObject(contextual)?.name === object.name) {
      return [];
    }
    const properties = this.getParts(contextual)
      .filter(target => target.flags & ts.TypeFlags.Object)
      .flatMap(target => this.checker.getPropertiesOfType(target))
      .filter(property => object.members.has(property.getName()));
    if (properties.length === 0) {
      const target = this.checker.typeToString(contextual).slice(0, 60);
      this.addOpaqueUse(parent, object, `passed as ${target}`);
    }
    // `Pick<ThemeStyles, 'a'>` leads back to our key, so its accesses are seen where they happen.
    return properties
      .filter(property => !this.findBySymbol(property))
      .map(property => object.members.get(property.getName()));
  }

  private addOpaqueUse(node: ts.Node, {name}: StyleObject, reason: string) {
    const sourceFile = node.getSourceFile();
    this.opaqueUses.push({
      object: name,
      file: this.getPath(sourceFile),
      line:
        sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
          .line + 1,
      text: node.getText().replace(/\s+/g, ' ').slice(0, 120),
      reason,
    });
  }

  /**
   * Keys that travel as strings: `const key: keyof ThemeStyles = 'textLarge'`, or a table of keys that ends in `styles[key]`. The access
   * itself can't tell which keys come by, so a string literal counts when the place it's written in only takes style keys.
   */
  private creditStringKeys() {
    const names = new Set(
      this.opaqueUses
        .filter(({reason}) => reason.startsWith('computed'))
        .map(({object}) => object),
    );
    const objects = [...this.styleObjects.values()].filter(({name}) =>
      names.has(name),
    );
    if (objects.length === 0) {
      return;
    }
    this.sourceFiles.forEach(sourceFile => {
      const file = this.getPath(sourceFile);
      if (file.startsWith(STYLES_DIR)) {
        return;
      }
      const source = TEST_FILE.test(file) ? 'test' : 'app';
      const visit = (node: ts.Node) => {
        if (
          ts.isStringLiteralLike(node) &&
          this.memberNames.has(node.text) &&
          !ts.isImportDeclaration(node.parent)
        ) {
          const type = this.checker.getContextualType(node);
          const keys = type ? this.getParts(type) : [];
          objects
            .find(
              ({members}) =>
                keys.length > 0 &&
                keys.every(
                  key =>
                    (key.isStringLiteral() && members.has(key.value)) ||
                    !!(key.flags & ts.TypeFlags.Undefined),
                ),
            )
            ?.members.get(node.text)
            ?.references.push({file, source, isTypeOnly: false});
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
    });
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

  logInfo('Reading the style system and every file that uses it...');
  const finder = new ComprehensiveStylesFinder(cli.namedArgs.root);

  const indexStructureProblem = finder.getIndexStructureProblem();
  if (indexStructureProblem) {
    logError(indexStructureProblem);
    process.exit(1);
  }

  const unusedStyles = finder.findUnusedStyles();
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
