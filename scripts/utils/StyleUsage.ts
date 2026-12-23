/* eslint-disable no-bitwise -- the TypeScript API keeps its flags in bit masks */
/**
 * Who uses what in `src/styles`, answered by the type checker instead of by text.
 *
 * Every named thing in the style system becomes an entity: the keys of `src/styles/index.ts`, helper classes, variables, theme keys, colours,
 * members of `StyleUtils`, font keys, and the remaining top-level declarations of the style files. Then every file of the app and its tests is
 * walked, and each access is resolved to the entity it really reads. `styles.container` in a file with its own `StyleSheet.create` therefore
 * says nothing about our `container`, while `Pick<ThemeStyles, 'link'>`, destructuring and `styles[condition ? 'a' : 'b']` all count.
 *
 * A reference made inside the style files belongs to the entity it stands in. Entities that can't be reached from the app are dead, either
 * directly (nothing refers to them) or through a chain (only dead entities do).
 */
import fs from 'fs';
import {globSync} from 'glob';
import path from 'path';
import ts from 'typescript';

type StyleEntityKind =
  | 'style'
  | 'helper'
  | 'variable'
  | 'themeKey'
  | 'color'
  | 'styleUtil'
  | 'font'
  | 'declaration';

type ReferenceSource = 'app' | 'test' | 'styles';

type StyleReference = {
  file: string;
  line: number;
  source: ReferenceSource;
  /** The entity whose definition holds the reference. Only for references inside the style files. */
  from?: StyleEntity;
  /** A mention in a type, such as `Pick<typeof variables, 'fabBottom'>`. It reads no value. */
  isTypeOnly: boolean;
};

type StyleEntity = {
  id: string;
  kind: StyleEntityKind;
  name: string;
  file: string;
  line: number;
  column: number;
  references: StyleReference[];
};

/** `used`: the app reads it. `test`: only tests do. `chain`: only dead entities do. `dead`: nothing does. */
type StyleEntityStatus = 'used' | 'test' | 'chain' | 'dead';

/** A place where a whole object leaves the checker's sight, so single keys can't be followed. To be read by a person. */
type OpaqueUse = {
  file: string;
  line: number;
  object: string;
  text: string;
  reason: string;
};

type StyleProgram = {
  rootDir: string;
  program: ts.Program;
  checker: ts.TypeChecker;
  /** The app's own files and its tests, without packages. */
  files: ts.SourceFile[];
};

const STYLES_DIR = 'src/styles/';
const INDEX_FILE = 'src/styles/index.ts';
const VARIABLES_FILE = 'src/styles/variables.ts';
const COLORS_FILE = 'src/styles/theme/colors.ts';
const THEME_TYPES_FILE = 'src/styles/theme/types.ts';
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
const PLATFORM_FILE = /\.(native|ios|android|web|website)(?=\.[jt]sx?$)/;

/** Names that objects of the style system go by. Only used to decide where to ask the checker for a type. */
const STYLE_OBJECT_NAME =
  /style|theme|variables|colors|font|spacing|sizing|flex|display|overflow|positioning|cursor|borders|weight|space|select/i;

/**
 * Packages whose types a style object can pass through. The others are left out, which more than halves the memory: a value from one of them
 * is typed `any`, and `StyleUsage.untypedAccesses` lists each access on such a value that has the name of a style.
 */
const TYPED_PACKAGES = /^(react|react-native|type-fest)(\/|$)/;

/** Creates a type-checked program from a checkout. Types are only computed for the nodes that get asked about. */
function createStyleProgram(
  rootDir: string,
  {
    patterns = SOURCE_FILES,
    hasAllPackages = false,
  }: {patterns?: string[]; hasAllPackages?: boolean} = {},
): StyleProgram {
  const root = path.resolve(rootDir);
  const configFile = path.join(root, 'tsconfig.json');
  const parsed = fs.existsSync(configFile)
    ? ts.parseJsonConfigFileContent(
        ts.readConfigFile(configFile, file => fs.readFileSync(file, 'utf8'))
          .config,
        // The file list of the config isn't used, so it isn't collected from disk either.
        {...ts.sys, readDirectory: () => []},
        root,
      ).options
    : {};
  const options: ts.CompilerOptions = {
    ...parsed,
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
  host.resolveModuleNameLiterals = (literals, containingFile, redirect) =>
    literals.map(({text}) => {
      const isInPackage = containingFile.includes('/node_modules/');
      const isOwn =
        text.startsWith('.') || aliases.some(alias => text.startsWith(alias));
      return isOwn ||
        hasAllPackages ||
        (isInPackage && !text.startsWith('node:')) ||
        TYPED_PACKAGES.test(text)
        ? ts.resolveModuleName(
            text,
            containingFile,
            options,
            host,
            cache,
            redirect,
          )
        : {resolvedModule: undefined};
    });
  const rootNames = globSync(patterns, {cwd: root, nodir: true})
    .sort()
    .map(file => path.join(root, file));
  const program = ts.createProgram({rootNames, options, host});
  const own = new Set(rootNames.map(file => path.normalize(file)));
  return {
    rootDir: root,
    program,
    checker: program.getTypeChecker(),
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

function getPropertyName(
  node: ts.ObjectLiteralElementLike | ts.TypeElement,
): string | undefined {
  const {name} = node;
  return name &&
    (ts.isIdentifier(name) ||
      ts.isStringLiteral(name) ||
      ts.isNumericLiteral(name))
    ? name.text
    : undefined;
}

type StyleFunction =
  ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration;

function isStyleFunction(node: ts.Node | undefined): node is StyleFunction {
  return (
    !!node &&
    (ts.isArrowFunction(node) ||
      ts.isFunctionExpression(node) ||
      ts.isFunctionDeclaration(node))
  );
}

/** What a file exports as default, followed through `const x = ...; export default x`. */
function getDefaultExport(
  sourceFile: ts.SourceFile,
): ts.Expression | StyleFunction | undefined {
  const assignment = sourceFile.statements.find(
    (statement): statement is ts.ExportAssignment =>
      ts.isExportAssignment(statement) && !statement.isExportEquals,
  );
  if (!assignment) {
    return sourceFile.statements.find(
      (statement): statement is ts.FunctionDeclaration =>
        ts.isFunctionDeclaration(statement) &&
        !!statement.modifiers?.some(
          modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword,
        ),
    );
  }
  const expression = unwrap(assignment.expression);
  return ts.isIdentifier(expression)
    ? findTopLevelValue(sourceFile, expression.text)
    : expression;
}

function findTopLevelValue(
  sourceFile: ts.SourceFile,
  name: string,
): ts.Expression | StyleFunction | undefined {
  for (const statement of sourceFile.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name) {
      return statement;
    }
    if (ts.isVariableStatement(statement)) {
      const declaration = statement.declarationList.declarations.find(
        item => ts.isIdentifier(item.name) && item.name.text === name,
      );
      if (declaration?.initializer) {
        return unwrap(declaration.initializer);
      }
    }
  }
  return undefined;
}

type IndexStructure = {
  rootName?: string;
  /** Functions the root spreads (`...staticStyles(theme)`), in order. */
  spreadFunctionNames: string[];
  /** The object literals that hold the keys, by the name of their function. */
  objects: Map<string, ts.ObjectLiteralExpression>;
};

/**
 * Reads the shape of `src/styles/index.ts` without knowing any function names. The root is the identifier in `export default <root>`, and the
 * keys are in the root's own object and in that of every function it spreads. So one `styles(theme)` function works, and so does a root that
 * spreads `staticStyles`, `dynamicStyles` and `plainStyles`.
 */
function readIndexStructure(sourceFile: ts.SourceFile): IndexStructure {
  const structure: IndexStructure = {
    spreadFunctionNames: [],
    objects: new Map(),
  };
  const assignment = sourceFile.statements.find(
    (statement): statement is ts.ExportAssignment =>
      ts.isExportAssignment(statement) && ts.isIdentifier(statement.expression),
  );
  if (!assignment) {
    return structure;
  }
  const rootName = (assignment.expression as ts.Identifier).text;
  const root = findTopLevelValue(sourceFile, rootName);
  if (!isStyleFunction(root)) {
    return structure;
  }
  structure.rootName = rootName;
  const rootObject = getStyleObject(root.body);
  if (!rootObject) {
    return structure;
  }
  structure.objects.set(rootName, rootObject);
  rootObject.properties.forEach(property => {
    if (
      !ts.isSpreadAssignment(property) ||
      !ts.isCallExpression(property.expression) ||
      !ts.isIdentifier(property.expression.expression)
    ) {
      return;
    }
    const name = property.expression.expression.text;
    structure.spreadFunctionNames.push(name);
    const styleFunction = findTopLevelValue(sourceFile, name);
    const object = isStyleFunction(styleFunction)
      ? getStyleObject(styleFunction.body)
      : undefined;
    if (object) {
      structure.objects.set(name, object);
    }
  });
  return structure;
}

/** `src/styles/utils/cursor/index.native.ts` and its siblings all make up the module `cursor`. */
function getModuleName(file: string, folder: string): string {
  return file
    .slice(folder.length)
    .replace(PLATFORM_FILE, '')
    .replace(/\.[jt]sx?$/, '')
    .replace(/\/index$/, '');
}

class StyleUsage {
  public readonly entities = new Map<string, StyleEntity>();

  public readonly opaqueUses: OpaqueUse[] = [];

  /** Accesses on a value typed `any`, by the name they read. They may or may not be ours. */
  public readonly untypedAccesses = new Map<
    string,
    Array<{file: string; line: number}>
  >();

  public readonly indexStructure: IndexStructure;

  /** Helper keys that a key of the same name in `index.ts` or a later helper replaces. */
  public readonly shadowedKeys: Array<{entity: StyleEntity; by: StyleEntity}> =
    [];

  private readonly checker: ts.TypeChecker;

  private readonly rootDir: string;

  private readonly sourceFiles: ts.SourceFile[];

  private readonly byDeclaration = new Map<ts.Node, StyleEntity>();

  private readonly bySymbol = new Map<ts.Symbol, StyleEntity>();

  /** The members of a style object by its type, for types whose members have no declaration (`Record<'noWrap', ...>`). */
  private readonly byType = new Map<
    ts.Type,
    {name: string; members: Map<string, StyleEntity>}
  >();

  private readonly memberNames = new Set<string>();

  private readonly importers = new Map<string, Set<string>>();

  private statuses: Map<StyleEntity, StyleEntityStatus> | undefined;

  constructor({program, checker, files, rootDir}: StyleProgram) {
    this.checker = checker;
    this.rootDir = rootDir;
    this.sourceFiles = files;
    const index = program.getSourceFile(path.join(rootDir, INDEX_FILE));
    this.indexStructure = index
      ? readIndexStructure(index)
      : {spreadFunctionNames: [], objects: new Map()};

    this.registerHelpers();
    this.registerObjectFile(VARIABLES_FILE, 'variable');
    this.registerObjectFile(COLORS_FILE, 'color');
    this.registerTheme();
    this.registerFonts();
    if (index) {
      this.registerIndex(index);
    }
    this.registerStyleUtils();
    this.registerDeclarations();
    this.sourceFiles.forEach(file => this.collectReferences(file));
    this.creditStringKeys();
  }

  /** The checkout's path of a source file, with forward slashes. */
  public getPath(sourceFile: ts.SourceFile): string {
    return path
      .relative(this.rootDir, sourceFile.fileName)
      .split(path.sep)
      .join('/');
  }

  public getLine(node: ts.Node): number {
    const sourceFile = node.getSourceFile();
    return (
      sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line +
      1
    );
  }

  public getEntities(kind: StyleEntityKind): StyleEntity[] {
    return [...this.entities.values()].filter(entity => entity.kind === kind);
  }

  /** The style object a type stands for: `index`, `StyleUtils`, `theme`, `variables`, `colors`, `utils/spacing` and so on. */
  public getStyleObjectName(type: ts.Type): string | undefined {
    for (const part of this.getParts(type)) {
      const known = this.byType.get(part);
      if (known) {
        return known.name;
      }
    }
    return undefined;
  }

  /** Whether the checker knows a member of a style object, so that uses of it can be seen. */
  public isTyped(objectName: string, member: string): boolean {
    return [...this.byType.values()].some(
      ({name, members}) => name === objectName && members.has(member),
    );
  }

  public getStatus(entity: StyleEntity): StyleEntityStatus {
    this.statuses ??= this.computeStatuses();
    return this.statuses.get(entity) ?? 'dead';
  }

  /** The modules under `src/styles` that nobody imports, or that only hold dead code. */
  public getUnusedModules(): Array<{files: string[]; isImported: boolean}> {
    const modules = new Map<string, string[]>();
    this.sourceFiles.forEach(sourceFile => {
      const file = this.getPath(sourceFile);
      if (file.startsWith(STYLES_DIR) && !TEST_FILE.test(file)) {
        const name = getModuleName(file, '');
        modules.set(name, [...(modules.get(name) ?? []), file]);
      }
    });
    const result: Array<{files: string[]; isImported: boolean}> = [];
    modules.forEach((files, name) => {
      const isImported = (this.importers.get(name)?.size ?? 0) > 0;
      const members = [...this.entities.values()].filter(
        entity => getModuleName(entity.file, '') === name,
      );
      // A file that only passes on what another one holds has no members of its own.
      const isDead =
        members.length > 0 &&
        members.every(entity => this.getStatus(entity) !== 'used');
      if (!isImported || isDead) {
        result.push({files, isImported});
      }
    });
    return result;
  }

  private getStyleFiles(folder: string): ts.SourceFile[] {
    return this.sourceFiles.filter(file => {
      const name = this.getPath(file);
      return name.startsWith(folder) && !TEST_FILE.test(name);
    });
  }

  private findFile(name: string): ts.SourceFile | undefined {
    return this.sourceFiles.find(file => this.getPath(file) === name);
  }

  private register(
    kind: StyleEntityKind,
    id: string,
    name: string,
    node: ts.Node,
  ): StyleEntity {
    const fullId = `${kind}:${id}`;
    let entity = this.entities.get(fullId);
    if (!entity) {
      const sourceFile = node.getSourceFile();
      const {line, character} = sourceFile.getLineAndCharacterOfPosition(
        node.getStart(sourceFile),
      );
      entity = {
        id: fullId,
        kind,
        name,
        file: this.getPath(sourceFile),
        line: line + 1,
        column: character + 1,
        references: [],
      };
      this.entities.set(fullId, entity);
    }
    this.byDeclaration.set(node, entity);
    if (kind !== 'declaration') {
      this.memberNames.add(name);
    }
    return entity;
  }

  /** Remembers what each property of a type is, for accesses through a value of that type. */
  private registerType(
    type: ts.Type | undefined,
    name: string,
    resolve: (property: string) => StyleEntity | undefined,
  ) {
    if (!type || type.flags & ts.TypeFlags.Any) {
      return;
    }
    const members = new Map<string, StyleEntity>();
    this.checker.getPropertiesOfType(type).forEach(symbol => {
      const entity =
        this.findByDeclaration(symbol) ?? resolve(symbol.getName());
      if (entity) {
        members.set(symbol.getName(), entity);
        if (!symbol.declarations?.length) {
          this.bySymbol.set(symbol, entity);
        }
      }
    });
    if (members.size > 0 && !this.byType.has(type)) {
      this.byType.set(type, {name, members});
    }
  }

  private registerProperties(
    object: ts.ObjectLiteralExpression,
    kind: StyleEntityKind,
    prefix = '',
  ) {
    object.properties.forEach(property => {
      const name = getPropertyName(property);
      if (name !== undefined) {
        this.register(kind, `${prefix}${name}`, name, property);
      }
    });
  }

  /** `variables.ts` and `colors.ts`: one object as the default export. */
  private registerObjectFile(file: string, kind: StyleEntityKind) {
    const sourceFile = this.findFile(file);
    const value = sourceFile && getDefaultExport(sourceFile);
    if (!sourceFile || !value || !ts.isObjectLiteralExpression(value)) {
      return;
    }
    this.registerProperties(value, kind);
    this.registerType(
      this.getDefaultExportType(sourceFile),
      getModuleName(file, STYLES_DIR),
      name => this.entities.get(`${kind}:${name}`),
    );
  }

  private getDefaultExportType(sourceFile: ts.SourceFile): ts.Type | undefined {
    const moduleSymbol = this.checker.getSymbolAtLocation(sourceFile);
    let symbol = moduleSymbol?.exports?.get(ts.InternalSymbolName.Default);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
      symbol = this.checker.getAliasedSymbol(symbol);
    }
    return symbol && this.checker.getTypeOfSymbol(symbol);
  }

  /**
   * Helper classes: every module in `src/styles/utils` whose default export is an object of style objects. A module that is one style itself
   * (`pointerEventsNone`) stays a declaration.
   */
  private registerHelpers() {
    const folder = `${STYLES_DIR}utils/`;
    this.getStyleFiles(folder).forEach(sourceFile => {
      const file = this.getPath(sourceFile);
      if (
        file === STYLE_UTILS_FILE ||
        /^(FontUtils|generators)\//.test(file.slice(folder.length))
      ) {
        return;
      }
      const value = getDefaultExport(sourceFile);
      if (
        !value ||
        !ts.isObjectLiteralExpression(value) ||
        !value.properties.some(
          property =>
            ts.isShorthandPropertyAssignment(property) ||
            (ts.isPropertyAssignment(property) &&
              ts.isObjectLiteralExpression(unwrap(property.initializer))),
        )
      ) {
        return;
      }
      const module = getModuleName(file, folder);
      this.registerProperties(value, 'helper', `${module}.`);
      this.registerType(
        this.getDefaultExportType(sourceFile),
        `utils/${module}`,
        name => this.entities.get(`helper:${module}.${name}`),
      );
    });
  }

  private registerTheme() {
    const types = this.findFile(THEME_TYPES_FILE);
    const alias = types?.statements.find(
      (statement): statement is ts.TypeAliasDeclaration =>
        ts.isTypeAliasDeclaration(statement) &&
        statement.name.text === 'ThemeColors',
    );
    if (!alias || !ts.isTypeLiteralNode(alias.type)) {
      return;
    }
    alias.type.members.forEach(member => {
      const name = getPropertyName(member);
      if (name !== undefined) {
        this.register('themeKey', name, name, member);
      }
    });
    const resolve = (name: string) => this.entities.get(`themeKey:${name}`);
    this.registerType(this.checker.getTypeAtLocation(alias), 'theme', resolve);
    this.getStyleFiles(`${STYLES_DIR}theme/themes/`).forEach(sourceFile => {
      const value = getDefaultExport(sourceFile);
      if (value && ts.isObjectLiteralExpression(value)) {
        this.registerProperties(value, 'themeKey');
        this.registerType(
          this.getDefaultExportType(sourceFile),
          'theme',
          resolve,
        );
      }
    });
  }

  private registerFonts() {
    const folder = `${STYLES_DIR}utils/FontUtils/`;
    this.getStyleFiles(folder).forEach(sourceFile => {
      const value = getDefaultExport(sourceFile);
      const file = this.getPath(sourceFile);
      if (
        !value ||
        !ts.isObjectLiteralExpression(value) ||
        file === `${folder}index.ts`
      ) {
        return;
      }
      const group = file.includes('/fontWeight/') ? 'fontWeight' : 'fontFamily';
      this.registerProperties(value, 'font', `${group}.`);
      this.registerType(this.getDefaultExportType(sourceFile), group, name =>
        this.entities.get(`font:${group}.${name}`),
      );
    });
  }

  private registerIndex(sourceFile: ts.SourceFile) {
    this.indexStructure.objects.forEach(object =>
      this.registerProperties(object, 'style'),
    );
    const {rootName} = this.indexStructure;
    const root = rootName && findTopLevelValue(sourceFile, rootName);
    if (!root) {
      return;
    }
    const [signature] = this.checker
      .getTypeAtLocation(root)
      .getCallSignatures();
    if (!signature) {
      return;
    }
    const helpers = new Map<string, StyleEntity>();
    const rootObject = this.indexStructure.objects.get(rootName);
    rootObject?.properties.forEach(property => {
      if (!ts.isSpreadAssignment(property)) {
        return;
      }
      const type = this.checker.getTypeAtLocation(property.expression);
      this.byType.get(type)?.members.forEach((entity, name) => {
        const earlier = helpers.get(name);
        if (earlier && earlier !== entity) {
          this.shadowedKeys.push({entity: earlier, by: entity});
        }
        helpers.set(name, entity);
      });
    });
    helpers.forEach((entity, name) => {
      const own = this.entities.get(`style:${name}`);
      if (own) {
        this.shadowedKeys.push({entity, by: own});
      }
    });
    this.registerType(
      signature.getReturnType(),
      'index',
      name => this.entities.get(`style:${name}`) ?? helpers.get(name),
    );
  }

  private registerStyleUtils() {
    const sourceFile = this.findFile(STYLE_UTILS_FILE);
    const root = sourceFile && getDefaultExport(sourceFile);
    if (!sourceFile || !isStyleFunction(root)) {
      return;
    }
    const type = this.checker
      .getTypeAtLocation(root)
      .getCallSignatures()
      .at(0)
      ?.getReturnType();
    if (!type) {
      return;
    }
    this.checker.getPropertiesOfType(type).forEach(symbol => {
      symbol.declarations?.forEach(declaration => {
        this.register(
          'styleUtil',
          symbol.getName(),
          symbol.getName(),
          declaration,
        );
      });
    });
    // A generator declares its members in a type. The code behind them is in the object it returns.
    this.getStyleFiles(`${STYLES_DIR}utils/generators/`).forEach(file => {
      const generator = getDefaultExport(file);
      const object = isStyleFunction(generator)
        ? getStyleObject(generator.body)
        : undefined;
      object?.properties.forEach(property => {
        const name = getPropertyName(property);
        const entity =
          name === undefined
            ? undefined
            : this.entities.get(`styleUtil:${name}`);
        if (entity) {
          this.byDeclaration.set(property, entity);
          entity.file = this.getPath(file);
          entity.line = this.getLine(property);
        }
      });
    });
    this.registerType(type, 'StyleUtils', name =>
      this.entities.get(`styleUtil:${name}`),
    );
  }

  /** Everything else at the top level of the style files: constants, functions and types. */
  private registerDeclarations() {
    this.getStyleFiles(STYLES_DIR).forEach(sourceFile => {
      const module = getModuleName(this.getPath(sourceFile), STYLES_DIR);
      const assignment = sourceFile.statements.find(ts.isExportAssignment);
      const defaultName =
        assignment && ts.isIdentifier(assignment.expression)
          ? assignment.expression.text
          : undefined;
      // Platform siblings can name the constant they export differently, so the default export goes by `default` in all of them.
      const register = (name: string, node: ts.Node) =>
        this.register(
          'declaration',
          `${module}#${name === defaultName ? 'default' : name}`,
          name,
          node,
        );
      sourceFile.statements.forEach(statement => {
        if (ts.isVariableStatement(statement)) {
          statement.declarationList.declarations.forEach(declaration => {
            if (ts.isIdentifier(declaration.name)) {
              register(declaration.name.text, declaration);
            }
          });
        } else if (
          (ts.isFunctionDeclaration(statement) ||
            ts.isTypeAliasDeclaration(statement) ||
            ts.isInterfaceDeclaration(statement)) &&
          statement.name
        ) {
          register(statement.name.text, statement);
        } else if (statement === assignment && defaultName === undefined) {
          register('default', statement);
        }
      });
    });
  }

  private findByDeclaration(symbol: ts.Symbol | undefined) {
    if (!symbol) {
      return undefined;
    }
    const known = this.bySymbol.get(symbol);
    if (known) {
      return known;
    }
    for (const declaration of symbol.declarations ?? []) {
      const entity = this.byDeclaration.get(declaration);
      if (entity) {
        return entity;
      }
    }
    return undefined;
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

  private findMember(
    objectType: ts.Type,
    name: string,
    symbol?: ts.Symbol,
  ): StyleEntity | undefined {
    for (const part of this.getParts(objectType)) {
      const entity = this.byType.get(part)?.members.get(name);
      if (entity) {
        return entity;
      }
    }
    return this.findByDeclaration(
      symbol ?? this.checker.getPropertyOfType(objectType, name),
    );
  }

  /** Walks one file and adds a reference to every entity it reads. */
  private collectReferences(sourceFile: ts.SourceFile) {
    const file = this.getPath(sourceFile);
    let source: ReferenceSource = 'app';
    if (TEST_FILE.test(file)) {
      source = 'test';
    } else if (file.startsWith(STYLES_DIR)) {
      source = 'styles';
    }

    // Names in this file that stand for a declaration in the style files.
    const localNames = new Set<string>();
    if (source === 'styles') {
      sourceFile.statements.forEach(statement => {
        this.getDeclaredNames(statement).forEach(name => localNames.add(name));
      });
    }

    const addReference = (
      entity: StyleEntity | undefined,
      node: ts.Node,
      container: StyleEntity | undefined,
      isTypeOnly: boolean,
    ) => {
      if (!entity || entity === container) {
        return;
      }
      entity.references.push({
        file,
        line: this.getLine(node),
        source,
        from: source === 'styles' ? container : undefined,
        isTypeOnly,
      });
    };

    const visit = (
      node: ts.Node,
      outerContainer: StyleEntity | undefined,
      isInType: boolean,
    ) => {
      const container =
        source === 'styles'
          ? (this.byDeclaration.get(node) ?? outerContainer)
          : undefined;
      const isType =
        isInType ||
        (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node));

      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        this.collectImport(node, file, localNames);
        // Only a re-export (`export {x} from './y'`) is a use. An import counts where the name is used.
        if (
          ts.isExportDeclaration(node) &&
          node.moduleSpecifier &&
          node.exportClause &&
          ts.isNamedExports(node.exportClause)
        ) {
          node.exportClause.elements.forEach(element =>
            addReference(
              this.findDeclaration(element.name),
              element,
              container,
              node.isTypeOnly,
            ),
          );
        }
        return;
      }
      if (ts.isExportAssignment(node) && ts.isIdentifier(node.expression)) {
        return;
      }

      if (ts.isPropertyAccessExpression(node)) {
        this.checkAccess(node, file, (entity, at) =>
          addReference(entity, at, container, isType),
        );
      } else if (ts.isElementAccessExpression(node)) {
        this.checkComputedAccess(node, file, entity =>
          addReference(entity, node, container, isType),
        );
      } else if (ts.isObjectBindingPattern(node)) {
        this.checkDestructuring(node, file, (entity, at) =>
          addReference(entity, at, container, isType),
        );
      } else if (ts.isIndexedAccessTypeNode(node)) {
        this.addTypeKeys(
          this.checker.getTypeFromTypeNode(node.objectType),
          node.indexType,
          entity => addReference(entity, node, container, true),
        );
      } else if (
        ts.isTypeReferenceNode(node) &&
        node.typeArguments?.length === 2
      ) {
        const [object, keys] = node.typeArguments;
        this.addTypeKeys(
          this.checker.getTypeFromTypeNode(object),
          keys,
          entity => addReference(entity, node, container, true),
        );
      } else if (ts.isIdentifier(node)) {
        if (localNames.has(node.text) && this.isUse(node)) {
          addReference(this.findDeclaration(node), node, container, isType);
        }
        if (!isType && STYLE_OBJECT_NAME.test(node.text)) {
          this.checkWholeObject(node, file, container, entity =>
            addReference(entity, node, container, false),
          );
        }
      }
      ts.forEachChild(node, child => visit(child, container, isType));
    };
    visit(sourceFile, undefined, false);
  }

  private getDeclaredNames(statement: ts.Statement): string[] {
    if (ts.isVariableStatement(statement)) {
      return statement.declarationList.declarations.flatMap(({name}) =>
        ts.isIdentifier(name) ? [name.text] : [],
      );
    }
    return (ts.isFunctionDeclaration(statement) ||
      ts.isTypeAliasDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement)) &&
      statement.name
      ? [statement.name.text]
      : [];
  }

  private collectImport(
    node: ts.ImportDeclaration | ts.ExportDeclaration,
    file: string,
    localNames: Set<string>,
  ) {
    const target =
      node.moduleSpecifier &&
      this.checker.getSymbolAtLocation(node.moduleSpecifier)?.valueDeclaration;
    if (!target || !ts.isSourceFile(target)) {
      return;
    }
    const targetFile = this.getPath(target);
    if (!targetFile.startsWith(STYLES_DIR)) {
      return;
    }
    const module = getModuleName(targetFile, '');
    const importers = this.importers.get(module) ?? new Set();
    // A platform sibling that imports the plain file doesn't keep the module alive.
    if (getModuleName(file, '') !== module) {
      importers.add(file);
    }
    this.importers.set(module, importers);
    if (!ts.isImportDeclaration(node) || !node.importClause) {
      return;
    }
    const {name, namedBindings} = node.importClause;
    if (name) {
      localNames.add(name.text);
    }
    if (namedBindings && ts.isNamespaceImport(namedBindings)) {
      localNames.add(namedBindings.name.text);
    } else if (namedBindings) {
      namedBindings.elements.forEach(({name: local}) =>
        localNames.add(local.text),
      );
    }
  }

  private findDeclaration(node: ts.ModuleExportName): StyleEntity | undefined {
    let symbol = ts.isShorthandPropertyAssignment(node.parent)
      ? this.checker.getShorthandAssignmentValueSymbol(node.parent)
      : this.checker.getSymbolAtLocation(node);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
      symbol = this.checker.getAliasedSymbol(symbol);
    }
    return this.findByDeclaration(symbol);
  }

  /** Whether an identifier reads a value or a type, and isn't the name of a declaration, a property or an export. */
  private isUse(node: ts.Identifier): boolean {
    const {parent} = node;
    if (ts.isExportSpecifier(parent) || ts.isPropertyAccessExpression(parent)) {
      return ts.isPropertyAccessExpression(parent) && parent.name !== node;
    }
    if (ts.isShorthandPropertyAssignment(parent)) {
      return true;
    }
    if (ts.isQualifiedName(parent)) {
      return parent.left === node;
    }
    if (ts.isJsxAttribute(parent)) {
      return false;
    }
    return !('name' in parent && parent.name === node);
  }

  private checkAccess(
    node: ts.PropertyAccessExpression,
    file: string,
    add: (entity: StyleEntity, node: ts.Node) => void,
  ) {
    const name = node.name.text;
    if (!this.memberNames.has(name)) {
      return;
    }
    const symbol = this.checker.getSymbolAtLocation(node.name);
    const type = this.checker.getTypeAtLocation(node.expression);
    const entity = this.findMember(type, name, symbol);
    if (entity) {
      add(entity, node.name);
    } else if (!symbol && type.flags & ts.TypeFlags.Any) {
      const accesses = this.untypedAccesses.get(name) ?? [];
      accesses.push({file, line: this.getLine(node.name)});
      this.untypedAccesses.set(name, accesses);
    }
  }

  /** `styles['a']`, and `styles[key]` where the type of `key` says which keys it can be. */
  private checkComputedAccess(
    node: ts.ElementAccessExpression,
    file: string,
    add: (entity: StyleEntity) => void,
  ) {
    const type = this.checker.getTypeAtLocation(node.expression);
    const argument = this.checker.getTypeAtLocation(node.argumentExpression);
    const parts = this.getParts(argument);
    const keys = parts.flatMap(part =>
      part.isStringLiteral() ? [part.value] : [],
    );
    const known = this.getParts(type).find(part => this.byType.has(part));
    if (!known) {
      keys.forEach(key => {
        const entity = this.memberNames.has(key)
          ? this.findMember(type, key)
          : undefined;
        if (entity) {
          add(entity);
        }
      });
      return;
    }
    const {name, members} = this.byType.get(known) ?? {
      name: '',
      members: new Map<string, StyleEntity>(),
    };
    if (keys.length < parts.length || keys.length === members.size) {
      this.addOpaqueUse(node, file, name, 'computed key of any name');
      return;
    }
    keys.forEach(key => {
      const entity = members.get(key);
      if (entity) {
        add(entity);
      }
    });
  }

  private checkDestructuring(
    node: ts.ObjectBindingPattern,
    file: string,
    add: (entity: StyleEntity, node: ts.Node) => void,
  ) {
    let type: ts.Type | undefined;
    node.elements.forEach(element => {
      const nameNode = element.propertyName ?? element.name;
      if (element.dotDotDotToken) {
        type ??= this.checker.getTypeAtLocation(node);
        const object = this.getStyleObjectName(type);
        if (object) {
          this.addOpaqueUse(element, file, object, 'rest of a destructuring');
        }
        return;
      }
      if (
        (!ts.isIdentifier(nameNode) && !ts.isStringLiteral(nameNode)) ||
        !this.memberNames.has(nameNode.text)
      ) {
        return;
      }
      type ??= this.checker.getTypeAtLocation(node);
      const entity = this.findMember(type, nameNode.text);
      if (entity) {
        add(entity, element);
      }
    });
  }

  /** `ThemeStyles['a']`, `Pick<typeof variables, 'a' | 'b'>` and `Omit<...>`. */
  private addTypeKeys(
    objectType: ts.Type,
    keyNode: ts.TypeNode,
    add: (entity: StyleEntity) => void,
  ) {
    const members = this.getParts(objectType)
      .map(part => this.byType.get(part)?.members)
      .find(Boolean);
    if (!members) {
      return;
    }
    const keys = this.getParts(this.checker.getTypeFromTypeNode(keyNode));
    if (keys.length === members.size) {
      return;
    }
    keys.forEach(key => {
      const entity = key.isStringLiteral() ? members.get(key.value) : undefined;
      if (entity) {
        add(entity);
      }
    });
  }

  /**
   * A style object used as a whole: passed to a function, spread, or listed. Where it goes into a value of the same type, the accesses there
   * are seen anyway. Where it goes into a type of its own (`{link: TextStyle}`), the keys of that type are read. Anything else is opaque.
   */
  private checkWholeObject(
    node: ts.Identifier,
    file: string,
    container: StyleEntity | undefined,
    add: (entity: StyleEntity) => void,
  ) {
    let expression: ts.Expression = node;
    if (ts.isPropertyAccessExpression(node.parent)) {
      if (node.parent.name !== node) {
        return;
      }
      expression = node.parent;
    } else if (
      !this.isUse(node) ||
      (ts.isShorthandPropertyAssignment(node.parent) &&
        ts.isObjectBindingPattern(node.parent.parent))
    ) {
      return;
    }
    let {parent} = expression;
    while (
      ts.isParenthesizedExpression(parent) ||
      ts.isNonNullExpression(parent)
    ) {
      expression = parent;
      parent = parent.parent;
    }
    if (
      (ts.isPropertyAccessExpression(parent) ||
        ts.isElementAccessExpression(parent)) &&
      parent.expression === expression
    ) {
      return;
    }
    if (ts.isVariableDeclaration(parent) || ts.isImportClause(parent)) {
      return;
    }
    const type = this.checker.getTypeAtLocation(expression);
    const known = this.getParts(type).find(part => this.byType.has(part));
    const object = known && this.byType.get(known);
    if (!known || !object) {
      return;
    }

    if (
      ts.isSpreadAssignment(parent) ||
      ts.isSpreadElement(parent) ||
      ts.isJsxSpreadAttribute(parent)
    ) {
      // `...spacing` in the root of index.ts only registers the helpers.
      const isRegistration =
        ts.isSpreadAssignment(parent) &&
        [...this.indexStructure.objects.values()].includes(
          parent.parent as ts.ObjectLiteralExpression,
        );
      if (!isRegistration) {
        this.addOpaqueUse(parent, file, object.name, 'spread');
      }
      return;
    }
    if (this.isHookDependency(expression) || this.isComparison(parent)) {
      return;
    }
    // A theme is one entry of the object that holds both, and `{theme, styles}` hands them on under their own type.
    const contextual = this.checker.getContextualType(expression);
    if (!contextual) {
      if (
        !ts.isReturnStatement(parent) &&
        !ts.isArrowFunction(parent) &&
        !ts.isPropertyAssignment(parent) &&
        !ts.isShorthandPropertyAssignment(parent)
      ) {
        this.addOpaqueUse(parent, file, object.name, 'unknown context');
      }
      return;
    }
    const targets = this.getParts(contextual);
    if (
      targets.some(
        target =>
          target === known || this.byType.get(target)?.name === object.name,
      )
    ) {
      return;
    }
    let isRead = false;
    targets.forEach(target => {
      if (target.flags & ts.TypeFlags.Object) {
        this.checker.getPropertiesOfType(target).forEach(property => {
          const entity = object.members.get(property.getName());
          if (entity) {
            isRead = true;
            // `Pick<ThemeStyles, 'a'>` leads back to our key, so its accesses are seen where they happen.
            if (this.findByDeclaration(property) !== entity) {
              add(entity);
            }
          }
        });
      }
    });
    if (!isRead) {
      this.addOpaqueUse(
        parent,
        file,
        object.name,
        `passed as ${this.checker.typeToString(contextual).slice(0, 60)}`,
      );
    }
  }

  private isHookDependency(node: ts.Node): boolean {
    const list = node.parent;
    return (
      ts.isArrayLiteralExpression(list) &&
      ts.isCallExpression(list.parent) &&
      list.parent.arguments.length > 1 &&
      list.parent.arguments.at(-1) === list &&
      /(^|\.)use[A-Z]\w*$/.test(list.parent.expression.getText())
    );
  }

  private isComparison(node: ts.Node): boolean {
    return (
      ts.isBinaryExpression(node) ||
      ts.isPrefixUnaryExpression(node) ||
      ts.isIfStatement(node) ||
      ts.isTypeOfExpression(node)
    );
  }

  private addOpaqueUse(
    node: ts.Node,
    file: string,
    object: string,
    reason: string,
  ) {
    const line = this.getLine(node);
    const isKnown = this.opaqueUses.some(
      use =>
        use.file === file &&
        use.line === line &&
        use.object === object &&
        use.reason === reason,
    );
    if (!isKnown) {
      this.opaqueUses.push({
        file,
        line,
        object,
        text: node.getText().replace(/\s+/g, ' ').slice(0, 120),
        reason,
      });
    }
  }

  /**
   * Keys that travel as strings: `const key: keyof ThemeStyles = 'textLarge'`, or a table of keys that ends in `styles[key]`. The access
   * itself can't tell which keys come by, so a string literal counts when the place it's written in only takes style keys.
   */
  private creditStringKeys() {
    const objects = new Set(
      this.opaqueUses
        .filter(({reason}) => reason.startsWith('computed'))
        .map(({object}) => object),
    );
    if (objects.size === 0) {
      return;
    }
    const tables = [...this.byType.values()].filter(({name}) =>
      objects.has(name),
    );
    this.sourceFiles.forEach(sourceFile => {
      const file = this.getPath(sourceFile);
      const isTest = TEST_FILE.test(file);
      if (file.startsWith(STYLES_DIR)) {
        return;
      }
      const visit = (node: ts.Node) => {
        if (
          ts.isStringLiteralLike(node) &&
          this.memberNames.has(node.text) &&
          !ts.isImportDeclaration(node.parent)
        ) {
          const contextual = this.checker.getContextualType(node);
          const keys = contextual ? this.getParts(contextual) : [];
          const entity = tables
            .find(
              ({members}) =>
                keys.length > 0 &&
                keys.every(
                  key =>
                    (key.isStringLiteral() && members.has(key.value)) ||
                    !!(key.flags & ts.TypeFlags.Undefined),
                ),
            )
            ?.members.get(node.text);
          entity?.references.push({
            file,
            line: this.getLine(node),
            source: isTest ? 'test' : 'app',
            isTypeOnly: false,
          });
        }
        ts.forEachChild(node, visit);
      };
      visit(sourceFile);
    });
  }

  private computeStatuses(): Map<StyleEntity, StyleEntityStatus> {
    const outgoing = new Map<StyleEntity, StyleEntity[]>();
    this.entities.forEach(entity =>
      entity.references.forEach(({from, isTypeOnly}) => {
        if (from && this.countsAsUse(entity, isTypeOnly)) {
          outgoing.set(from, [...(outgoing.get(from) ?? []), entity]);
        }
      }),
    );
    const reach = (source: ReferenceSource): Set<StyleEntity> => {
      const reached = new Set<StyleEntity>();
      const queue = [...this.entities.values()].filter(entity =>
        entity.references.some(
          reference =>
            this.countsAsUse(entity, reference.isTypeOnly) &&
            // A reference in a style file outside any declaration runs when the file loads.
            (reference.source === source ||
              (source === 'app' &&
                reference.source === 'styles' &&
                !reference.from)),
        ),
      );
      while (queue.length > 0) {
        const entity = queue.pop();
        if (entity && !reached.has(entity)) {
          reached.add(entity);
          queue.push(...(outgoing.get(entity) ?? []));
        }
      }
      return reached;
    };
    const fromApp = reach('app');
    const fromTests = reach('test');
    const statuses = new Map<StyleEntity, StyleEntityStatus>();
    this.entities.forEach(entity => {
      let status: StyleEntityStatus = 'dead';
      if (fromApp.has(entity)) {
        status = 'used';
      } else if (fromTests.has(entity)) {
        status = 'test';
      } else if (
        entity.references.some(({isTypeOnly}) =>
          this.countsAsUse(entity, isTypeOnly),
        )
      ) {
        status = 'chain';
      }
      statuses.set(entity, status);
    });
    return statuses;
  }

  /** A type can mention a style without anything reading it. Only declarations, which include types, live on such a mention. */
  private countsAsUse(entity: StyleEntity, isTypeOnly: boolean): boolean {
    return !isTypeOnly || entity.kind === 'declaration';
  }
}

export default StyleUsage;
export {
  INDEX_FILE,
  STYLES_DIR,
  TEST_FILE,
  createStyleProgram,
  getDefaultExport,
  getModuleName,
  getPropertyName,
  getStyleObject,
  isStyleFunction,
  readIndexStructure,
  unwrap,
};
export type {
  IndexStructure,
  OpaqueUse,
  StyleEntity,
  StyleEntityKind,
  StyleEntityStatus,
  StyleProgram,
  StyleReference,
};
