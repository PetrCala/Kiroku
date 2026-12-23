#!/usr/bin/env bun
/**
 * Lists everything about the style system that a refactor could tidy up, with the place of each finding.
 *
 *   bun scripts/styles-migration/auditStyles.ts [--root=<checkout>] [--json=out.json] [--markdown=out.md]
 *
 * Uses come from the type checker (`utils/StyleUsage.ts`), values from running the style modules on every platform and theme
 * (`utils/StyleValues.ts`), and styles in components are computed from their source (`utils/StyleExpressions.ts`). Two styles count as equal
 * only when they are the same on web, iOS and Android, in both themes and at every font scale.
 */
import fs from 'fs';
import {globSync} from 'glob';
import path from 'path';
import ts from 'typescript';
import CLI from '../utils/CLI';
import {info as logInfo, success as logSuccess} from '../utils/Logger';
import writeStyleReport from './utils/StyleReport';
import StyleCatalog, {getShape, getShapeText} from './utils/StyleCatalog';
import type {Equivalents} from './utils/StyleCatalog';
import StyleEvaluator, {
  getCallName,
  getReturnedExpressions,
  isFunctionNode,
  shorten,
} from './utils/StyleExpressions';
import StyleTracer from './utils/StyleTracer';
import type {StyleRoute} from './utils/StyleTracer';
import StyleUsage, {
  STYLES_DIR,
  TEST_FILE,
  createStyleProgram,
  getDefaultExport,
  getModuleName,
  getPropertyName,
  unwrap,
} from '../utils/StyleUsage';
import type {
  OpaqueUse,
  StyleEntity,
  StyleEntityKind,
  StyleEntityStatus,
  StyleProgram,
} from '../utils/StyleUsage';
import {loadStyleCases, toPlain, toText} from './utils/StyleValues';
import type {StyleCase} from './utils/StyleValues';

type Place = {file: string; line: number};

type FileSize = {
  file: string;
  lines: number;
  codeLines: number;
  /** Numbers of the lines that hold code behind `//`. */
  commentedOutLines: number[];
  /** Keys of the object the file exports, or else the number of its exports. */
  entries: number;
};

type UnusedEntry = Place & {
  kind: StyleEntityKind;
  id: string;
  name: string;
  status: Exclude<StyleEntityStatus, 'used'>;
  /** What still refers to it: dead style code, tests, or types. */
  usedBy: string[];
  /** Scripts that name it, which read the style files as text. */
  scripts: string[];
};

/** A variable or helper that has the same number. `scaled` ones grow with the phone's text setting, so they never equal a literal. */
type ValueMatch = {
  name: string;
  isScaled: boolean;
  /** What the variable is for, by its name: `font size`, `radius`. */
  kind: string;
};

type StyleSheetKey = Place & {
  key: string;
  isStatic: boolean;
  isUsed: boolean;
  text: string;
  value?: unknown;
  reason?: string;
  equivalents?: Equivalents;
};

type SheetEntry = {
  entry: StyleSheetKey;
  object?: ts.ObjectLiteralExpression;
};

type InlineObject = Place & {
  props: string[];
  route: StyleRoute;
  isStatic: boolean;
  text: string;
  reason?: string;
  /** Properties whose value is fixed, in an object where others depend on the moment. */
  staticProperties?: string[];
  equivalents?: Equivalents;
};

type RawColor = Place & {
  kind: 'hex' | 'rgb' | 'hsl' | 'name' | 'transparent' | 'alpha suffix';
  text: string;
  /** The property, prop or constant it's given to. */
  target: string;
  /** Entries of colors.ts and theme keys with this value. */
  colors: string[];
  themeKeys: string[];
};

type RawTypography = Place & {
  property: string;
  text: string;
  variables: ValueMatch[];
};

type RawNumber = Place & {
  area: 'index' | 'styleUtils' | 'components';
  group: 'spacing' | 'size' | 'position' | 'radius' | 'border width';
  property: string;
  value: number;
  /** Whether the number is only a part of the value, as in `44 + 10`. */
  isPartial: boolean;
};

type NumberSummary = {
  value: number;
  index: number;
  styleUtils: number;
  components: number;
  properties: Record<string, number>;
  helpers: string[];
  variables: ValueMatch[];
};

type SystemImport = Place & {module: string; names: string[]};

type DuplicateValues = {value: string; names: string[]; kind?: string};

type StyleAudit = {
  sizes: {
    files: FileSize[];
    total: Record<
      'lines' | 'codeLines' | 'commentedOutLines' | 'entries',
      number
    >;
  };
  counts: Record<StyleEntityKind, Record<StyleEntityStatus, number>>;
  unused: UnusedEntry[];
  unusedModules: Array<{files: string[]; isImported: boolean}>;
  /** Files of the app that can't be reached from its entry points, and the style keys only they read. */
  unloadedFiles: string[];
  onlyInUnloadedFiles: Array<{id: string; files: string[]}>;
  opaqueUses: OpaqueUse[];
  untypedUses: Array<Place & {name: string}>;
  duplicates: {
    keys: Array<{keys: Array<Place & {name: string}>; value: unknown}>;
    /** Keys that only look the same: equal at font scale 1, different on a phone with larger text. */
    keysAtScaleOneOnly: string[][];
    helperEquivalents: Array<Place & {name: string; helpers: string[][]}>;
    helpers: string[][];
    shadowed: Array<{name: string; by: string}>;
    variables: DuplicateValues[];
    colors: DuplicateValues[];
    themeKeys: DuplicateValues[];
  };
  undefinedValues: Array<Place & {name: string; properties: string[]}>;
  nearDuplicates: ReturnType<StyleCatalog['getNearDuplicates']>;
  styleSheets: StyleSheetKey[];
  inlineStyles: InlineObject[];
  /** Styles that more than one place in the components writes out: candidates for one named key. */
  repeatedStyles: Array<{value: unknown; places: Place[]}>;
  animatedStyles: Place[];
  rawColors: RawColor[];
  colorImports: SystemImport[];
  rawTypography: RawTypography[];
  rawNumbers: {all: RawNumber[]; byValue: NumberSummary[]};
  access: {
    hooks: Record<string, number>;
    imports: SystemImport[];
    /** Imports of the styles, the themes or `StyleUtils` themselves, which a component should get from a hook. */
    bypasses: SystemImport[];
  };
};

const TYPOGRAPHY_PROPERTY =
  /^(fontSize|lineHeight|fontWeight|fontFamily|letterSpacing)$/;

const COLOR_TARGET = /color|colour|fill|stroke|tint|background|shadow|border/i;

const HEX_COLOR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi;
const FUNCTION_COLOR = /\b(rgb|hsl)a?\([^)]*\)?/gi;
const COLOR_NAMES = new Set(
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato transparent turquoise violet wheat white whitesmoke yellow yellowgreen'.split(
    ' ',
  ),
);

/** Style modules a component is meant to import. The rest comes from the hooks. */
const ALLOWED_IMPORT =
  /^(variables|utils\/FontUtils|utils\/(cursor\/)?types|theme\/types|theme\/context\/)/;

function getNumberGroup(property: string): RawNumber['group'] | undefined {
  if (/^(margin|padding)|^(gap|rowGap|columnGap)$/.test(property)) {
    return 'spacing';
  }
  if (/^((min|max)?(width|height)|flexBasis)$/i.test(property)) {
    return 'size';
  }
  if (/^(top|right|bottom|left|start|end|inset\w*)$/.test(property)) {
    return 'position';
  }
  if (/^border\w*Radius$/.test(property)) {
    return 'radius';
  }
  return /^(border\w*|outline)Width$/.test(property)
    ? 'border width'
    : undefined;
}

/** What a variable is for, by its name. Two of the same kind with one value are likely one thing with two names. */
function getVariableKind(name: string): string {
  const kinds: Array<[RegExp, string]> = [
    [/radius/i, 'radius'],
    [/fontSize\w*Height|lineHeight|LineHeight/, 'line height'],
    [/fontSize|FontSize/, 'font size'],
    [/avatar\w*Size|avatarSize/, 'avatar size'],
    [/icon/i, 'icon size'],
    [/breakpoint/i, 'breakpoint'],
    [/opacity|dimValue/i, 'opacity'],
    [/duration/i, 'duration'],
    [/percentage/i, 'share'],
    [/spacing|margin|gutter|bottom$/i, 'spacing'],
    [/height|width|size/i, 'component size'],
  ];
  return kinds.find(([pattern]) => pattern.test(name))?.[1] ?? 'other';
}

/** The numbers in an expression that are part of its value: `isWide ? 20 : 0` has two, `44 + 10` has two parts. */
function findNumbers(
  expression: ts.Expression,
): Array<{node: ts.Node; value: number; isPartial: boolean}> {
  const result: ReturnType<typeof findNumbers> = [];
  const visit = (current: ts.Expression, isPartial: boolean) => {
    const node = unwrap(current);
    if (ts.isNumericLiteral(node)) {
      result.push({node, value: Number(node.text), isPartial});
    } else if (
      ts.isPrefixUnaryExpression(node) &&
      node.operator === ts.SyntaxKind.MinusToken &&
      ts.isNumericLiteral(node.operand)
    ) {
      result.push({node, value: -Number(node.operand.text), isPartial});
    } else if (ts.isConditionalExpression(node)) {
      visit(node.whenTrue, isPartial);
      visit(node.whenFalse, isPartial);
    } else if (ts.isBinaryExpression(node)) {
      const isChoice = [
        ts.SyntaxKind.QuestionQuestionToken,
        ts.SyntaxKind.BarBarToken,
        ts.SyntaxKind.AmpersandAmpersandToken,
      ].includes(node.operatorToken.kind);
      visit(node.left, isPartial || !isChoice);
      visit(node.right, isPartial || !isChoice);
    }
  };
  visit(expression, false);
  return result;
}

/** The property, prop, constant or parameter that a value is given to, through the conditions and lists around it. */
function getTargetName(node: ts.Node): string {
  let current = node.parent;
  while (current) {
    if (
      ts.isPropertyAssignment(current) ||
      ts.isJsxAttribute(current) ||
      ts.isVariableDeclaration(current) ||
      ts.isParameter(current) ||
      ts.isBindingElement(current) ||
      ts.isPropertyDeclaration(current)
    ) {
      return current.name.getText();
    }
    if (ts.isCallExpression(current)) {
      return `${getCallName(current)}()`;
    }
    if (isFunctionNode(current) && current.name) {
      return `${current.name.text}()`;
    }
    if (
      ts.isStatement(current) &&
      !ts.isReturnStatement(current) &&
      !ts.isBlock(current)
    ) {
      return '';
    }
    current = current.parent;
  }
  return '';
}

class StyleAuditor {
  private readonly program: StyleProgram;

  private readonly usage: StyleUsage;

  private readonly cases: StyleCase[];

  private readonly evaluator: StyleEvaluator;

  private readonly catalog: StyleCatalog;

  /** The files of the app outside the style system, without tests. */
  private readonly appFiles: ts.SourceFile[];

  private readonly styleFiles: ts.SourceFile[];

  constructor(rootDir: string) {
    this.program = createStyleProgram(rootDir);
    this.usage = new StyleUsage(this.program);
    this.cases = loadStyleCases(rootDir);
    this.evaluator = new StyleEvaluator(this.program, this.usage, this.cases);
    this.catalog = new StyleCatalog(
      this.cases,
      this.usage.getEntities('style').map(({name}) => name),
      this.usage
        .getEntities('helper')
        .map(({id, name}) => ({
          name,
          module: id.slice('helper:'.length, -name.length - 1),
        }))
        .filter(({name}) => name in this.cases[0].styles),
    );
    // In order of their paths, so every list below is too.
    const files = this.program.files
      .filter(file => !TEST_FILE.test(this.usage.getPath(file)))
      .sort((a, b) =>
        this.usage.getPath(a).localeCompare(this.usage.getPath(b)),
      );
    this.appFiles = files.filter(
      file => !this.usage.getPath(file).startsWith(STYLES_DIR),
    );
    this.styleFiles = files.filter(file =>
      this.usage.getPath(file).startsWith(STYLES_DIR),
    );
  }

  public run(): StyleAudit {
    const tracer = new StyleTracer(this.program, this.usage);
    const inlineNodes = tracer.getInlineStyles(this.appFiles);
    const sheets = this.findStyleSheets();
    const animatedStyles = this.findCalls('useAnimatedStyle');
    const unloadedFiles = this.findUnloadedFiles();
    const rawNumbers = this.findRawNumbers([
      ...inlineNodes.map(({node}) => node),
      ...sheets.flatMap(({object}) => (object ? [object] : [])),
      ...animatedStyles.flatMap(node => {
        const callback = node.arguments.at(0);
        return isFunctionNode(callback)
          ? getReturnedExpressions(callback)
              .map(unwrap)
              .filter(ts.isObjectLiteralExpression)
          : [];
      }),
    ]);
    const imports = this.findSystemImports();
    const inlineStyles = inlineNodes.map(
      ({node, props, route}): InlineObject => {
        const result = this.evaluator.evaluate(node);
        return {
          ...this.getPlace(node),
          props: [...props].sort(),
          route,
          isStatic: result.isStatic,
          text: shorten(node, 400),
          ...(result.isStatic
            ? {equivalents: this.catalog.findEquivalents(result.values)}
            : {
                reason: result.reason,
                staticProperties: this.getStaticProperties(node),
              }),
        };
      },
    );
    return {
      sizes: this.getSizes(),
      counts: this.countStatuses(),
      unused: this.getUnused(),
      unusedModules: this.usage.getUnusedModules(),
      unloadedFiles: [...unloadedFiles].sort(),
      onlyInUnloadedFiles: this.findOnlyIn(unloadedFiles),
      opaqueUses: this.usage.opaqueUses,
      untypedUses: this.getUntypedUses(),
      duplicates: this.getDuplicates(),
      undefinedValues: this.findUndefinedValues(),
      nearDuplicates: this.catalog.getNearDuplicates(),
      styleSheets: sheets.map(({entry}) => entry),
      inlineStyles,
      repeatedStyles: this.groupByValue([
        ...inlineNodes.map(({node}) => node),
        ...sheets.flatMap(({object}) => (object ? [object] : [])),
      ]),
      animatedStyles: animatedStyles.map(node => this.getPlace(node)),
      rawColors: this.findRawColors(),
      colorImports: imports.filter(({module}) => module === 'theme/colors'),
      rawTypography: this.findRawTypography(),
      rawNumbers: {
        all: rawNumbers,
        byValue: this.summarizeNumbers(rawNumbers),
      },
      access: {
        hooks: Object.fromEntries(
          ['useThemeStyles', 'useStyleUtils', 'useTheme'].map(name => [
            name,
            new Set(this.findCalls(name).map(node => this.getPlace(node).file))
              .size,
          ]),
        ),
        imports,
        bypasses: imports.filter(({module}) => !ALLOWED_IMPORT.test(module)),
      },
    };
  }

  private getPlace(node: ts.Node): Place {
    return {
      file: this.usage.getPath(node.getSourceFile()),
      line: this.usage.getLine(node),
    };
  }

  private visitAll(files: ts.SourceFile[], callback: (node: ts.Node) => void) {
    files.forEach(file => {
      const visit = (node: ts.Node) => {
        callback(node);
        ts.forEachChild(node, visit);
      };
      visit(file);
    });
  }

  private findCalls(name: string): ts.CallExpression[] {
    const calls: ts.CallExpression[] = [];
    this.visitAll(this.appFiles, node => {
      if (ts.isCallExpression(node) && getCallName(node) === name) {
        calls.push(node);
      }
    });
    return calls;
  }

  private getSizes(): StyleAudit['sizes'] {
    const files = this.styleFiles.map((sourceFile): FileSize => {
      const {text} = sourceFile;
      const lines = text.split('\n');
      if (lines.at(-1) === '') {
        lines.pop();
      }
      const codeLines = new Set<number>();
      const visit = (node: ts.Node) => {
        if (node.getChildCount(sourceFile) === 0 && node.getWidth() > 0) {
          const first = sourceFile.getLineAndCharacterOfPosition(
            node.getStart(sourceFile),
          ).line;
          const last = sourceFile.getLineAndCharacterOfPosition(
            node.getEnd(),
          ).line;
          for (let line = first; line <= last; line++) {
            codeLines.add(line);
          }
        }
        node.getChildren(sourceFile).forEach(visit);
      };
      visit(sourceFile);
      return {
        file: this.usage.getPath(sourceFile),
        lines: lines.length,
        codeLines: codeLines.size,
        commentedOutLines: StyleAuditor.findCommentedOutLines(lines, codeLines),
        entries: this.countEntries(sourceFile),
      };
    });
    const sum = (key: 'lines' | 'codeLines' | 'entries') =>
      files.reduce((total, file) => total + file[key], 0);
    return {
      files: files.sort((a, b) => b.lines - a.lines),
      total: {
        lines: sum('lines'),
        codeLines: sum('codeLines'),
        commentedOutLines: files.flatMap(file => file.commentedOutLines).length,
        entries: sum('entries'),
      },
    };
  }

  /** Comment lines that would be code without the slashes, judged by how code lines end and begin. */
  private static findCommentedOutLines(
    lines: string[],
    codeLines: Set<number>,
  ): number[] {
    return lines.flatMap((line, index) => {
      const comment = /^\s*\/\/\s?(.*)$/.exec(line)?.[1].trim();
      const isCode =
        !codeLines.has(index) &&
        !!comment &&
        (/^(import|export|const|return)\b.*([;,({=]|=>)$/.test(comment) ||
          /^\(\{$/.test(comment) ||
          /^\.\.\.\w+(\.\w+)*,$/.test(comment) ||
          /^['"]?[\w.]+['"]?: .*[,{([]$/.test(comment) ||
          /^['"]?\w+['"]?: \S+$/.test(comment) ||
          /^\w+(\.\w+)*,$/.test(comment) ||
          /^[\])}]+[\])};,]*( satisfies .*;?)?$/.test(comment) ||
          /^\w+: '#[0-9A-Fa-f]+',( \/\/.*)?$/.test(comment));
      return isCode ? [index + 1] : [];
    });
  }

  private countEntries(sourceFile: ts.SourceFile): number {
    const file = this.usage.getPath(sourceFile);
    const members = [...this.usage.entities.values()].filter(
      entity =>
        entity.kind !== 'declaration' &&
        getModuleName(entity.file, '') === getModuleName(file, ''),
    ).length;
    if (members > 0) {
      return members;
    }
    const exported = getDefaultExport(sourceFile);
    if (exported && ts.isObjectLiteralExpression(exported)) {
      return exported.properties.length;
    }
    const symbol = this.program.checker.getSymbolAtLocation(sourceFile);
    return symbol ? this.program.checker.getExportsOfModule(symbol).length : 0;
  }

  private countStatuses(): StyleAudit['counts'] {
    const counts = {} as StyleAudit['counts'];
    this.usage.entities.forEach(entity => {
      counts[entity.kind] ??= {used: 0, test: 0, chain: 0, dead: 0};
      counts[entity.kind][this.usage.getStatus(entity)]++;
    });
    return counts;
  }

  private getUnused(): UnusedEntry[] {
    const entries: UnusedEntry[] = [];
    const {rootDir} = this.program;
    const scripts = globSync('scripts/**/*.{js,mjs,ts,sh}', {cwd: rootDir})
      .sort()
      .map(file => ({
        file,
        text: fs.readFileSync(path.join(rootDir, file), 'utf8'),
      }));
    this.usage.entities.forEach(entity => {
      const status = this.usage.getStatus(entity);
      if (status !== 'used') {
        entries.push({
          kind: entity.kind,
          id: entity.id,
          name: entity.name,
          file: entity.file,
          line: entity.line,
          status,
          usedBy: [
            ...new Set(
              entity.references.map(({from, file, line, isTypeOnly}) =>
                from
                  ? `${from.id}${isTypeOnly ? ' (type)' : ''}`
                  : `${file}:${line}`,
              ),
            ),
          ],
          scripts: scripts
            .filter(({text}) => new RegExp(`\\b${entity.name}\\b`).test(text))
            .map(({file}) => file),
        });
      }
    });
    return entries.sort(
      (a, b) =>
        a.kind.localeCompare(b.kind) ||
        a.file.localeCompare(b.file) ||
        a.line - b.line,
    );
  }

  /** Files that no import leads to from `index.js`. A style that only they read is as dead as they are. */
  private findUnloadedFiles(): Set<string> {
    const files = this.program.files.filter(
      file => !TEST_FILE.test(this.usage.getPath(file)),
    );
    const modules = new Map<string, ts.SourceFile[]>();
    files.forEach(file => {
      const name = getModuleName(this.usage.getPath(file), '');
      modules.set(name, [...(modules.get(name) ?? []), file]);
    });
    const queue = [...modules.keys()].filter(name => !name.includes('/'));
    if (queue.length === 0) {
      return new Set();
    }
    const loaded = new Set<string>();
    while (queue.length > 0) {
      const name = queue.pop();
      if (name === undefined || loaded.has(name)) {
        continue;
      }
      loaded.add(name);
      modules.get(name)?.forEach(file => {
        this.getImportedModules(file).forEach(target => queue.push(target));
      });
    }
    return new Set(
      files
        .map(file => this.usage.getPath(file))
        .filter(
          file =>
            !loaded.has(getModuleName(file, '')) && !file.endsWith('.d.ts'),
        ),
    );
  }

  private getImportedModules(sourceFile: ts.SourceFile): string[] {
    const specifiers: string[] = [];
    const visit = (node: ts.Node) => {
      const specifier =
        ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
          ? node.moduleSpecifier
          : undefined;
      if (specifier && ts.isStringLiteral(specifier)) {
        specifiers.push(specifier.text);
      }
      if (
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          node.expression.getText(sourceFile) === 'require')
      ) {
        const argument = node.arguments.at(0);
        if (argument && ts.isStringLiteralLike(argument)) {
          specifiers.push(argument.text);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    const [{loader}] = this.cases;
    return specifiers.flatMap(specifier => {
      const base = loader.resolveBase(specifier, sourceFile.fileName);
      return base
        ? [
            getModuleName(
              path
                .relative(this.program.rootDir, base)
                .split(path.sep)
                .join('/'),
              '',
            ),
          ]
        : [];
    });
  }

  private findOnlyIn(files: Set<string>): StyleAudit['onlyInUnloadedFiles'] {
    return [...this.usage.entities.values()]
      .filter(entity => entity.kind !== 'declaration')
      .map(({id, references}) => ({
        id,
        files: [
          ...new Set(
            references
              .filter(({source}) => source !== 'test')
              .map(({file}) => file),
          ),
        ],
      }))
      .filter(
        ({files: users}) =>
          users.length > 0 && users.every(file => files.has(file)),
      );
  }

  /** Accesses without a type that carry the name of something reported unused: possible uses the checker couldn't confirm. */
  private getUntypedUses(): StyleAudit['untypedUses'] {
    const names = new Set(this.getUnused().map(({name}) => name));
    return [...this.usage.untypedAccesses]
      .filter(([name]) => names.has(name))
      .flatMap(([name, places]) => places.map(place => ({name, ...place})));
  }

  private getKeyPlace(name: string): Place & {name: string} {
    const entity = this.usage.entities.get(`style:${name}`);
    return {name, file: entity?.file ?? '', line: entity?.line ?? 0};
  }

  private getDuplicates(): StyleAudit['duplicates'] {
    const [first] = this.cases;
    const groups = this.catalog.getDuplicates();
    const isAtScaleOne = ({environment}: StyleCase) =>
      environment.fontScale === 1;
    const scaleOne = new StyleCatalog(
      this.cases.filter(isAtScaleOne),
      this.usage.getEntities('style').map(({name}) => name),
      [],
    );
    const known = new Set(groups.map(names => names.join()));

    const group = (
      entities: StyleEntity[],
      getValues: (name: string) => unknown[],
      getKind?: (name: string) => string,
    ): DuplicateValues[] => {
      const byValue = new Map<string, DuplicateValues>();
      entities.forEach(({name}) => {
        const texts = [...new Set(getValues(name).map(value => toText(value)))];
        const kind = getKind?.(name);
        const key = JSON.stringify([
          kind,
          getValues(name).map(value => toText(value)),
        ]);
        const entry = byValue.get(key) ?? {
          value: texts.join(' | '),
          names: [],
          kind,
        };
        entry.names.push(name);
        byValue.set(key, entry);
      });
      return [...byValue.values()].filter(({names}) => names.length > 1);
    };

    return {
      keys: groups.map(names => ({
        keys: names.map(name => this.getKeyPlace(name)),
        value: toPlain(first.styles[names[0]]),
      })),
      keysAtScaleOneOnly: scaleOne
        .getDuplicates()
        .filter(names => !known.has(names.join())),
      helperEquivalents: this.catalog.keys.flatMap(({name, values}) => {
        const {helpers} = this.catalog.findEquivalents(values, name);
        return helpers.length > 0 ? [{...this.getKeyPlace(name), helpers}] : [];
      }),
      helpers: this.catalog.getHelperDuplicates(),
      shadowed: this.usage.shadowedKeys.map(({entity, by}) => ({
        name: entity.id,
        by: by.id,
      })),
      variables: group(
        this.usage.getEntities('variable'),
        name => this.cases.map(({variables}) => variables[name]),
        getVariableKind,
      ),
      colors: group(this.usage.getEntities('color'), name => [
        String(first.colors[name]).toUpperCase(),
      ]),
      themeKeys: group(
        this.usage
          .getEntities('themeKey')
          .filter(({name}) => typeof first.theme[name] === 'string'),
        name => this.cases.map(({theme}) => theme[name]),
      ),
    };
  }

  /** Properties set to `undefined`. With `StyleSheet.create` they clear an earlier style on web too, which a plain object doesn't do. */
  private findUndefinedValues(): StyleAudit['undefinedValues'] {
    return this.catalog.keys.flatMap(({name, values}) => {
      const properties = [
        ...new Set(
          values.flatMap(value =>
            Object.keys(value).filter(key => value[key] === undefined),
          ),
        ),
      ];
      return properties.length > 0
        ? [{...this.getKeyPlace(name), properties}]
        : [];
    });
  }

  private findStyleSheets(): SheetEntry[] {
    const {checker} = this.program;
    return this.findCalls('StyleSheet.create').flatMap((call): SheetEntry[] => {
      const argument = call.arguments.at(0);
      const sheet = argument && unwrap(argument);
      if (!sheet || !ts.isObjectLiteralExpression(sheet)) {
        return [
          {
            entry: {
              ...this.getPlace(call),
              key: '<not an object literal>',
              isStatic: false,
              isUsed: true,
              text: shorten(call),
            },
          },
        ];
      }
      const usedProperties = new Set<ts.Node>();
      this.visitAll([call.getSourceFile()], node => {
        if (ts.isPropertyAccessExpression(node)) {
          checker
            .getSymbolAtLocation(node.name)
            ?.declarations?.forEach(declaration =>
              usedProperties.add(declaration),
            );
        } else if (
          ts.isElementAccessExpression(node) ||
          ts.isExportAssignment(node)
        ) {
          // A computed key or an exported sheet: any of its keys can be read.
          checker
            .getPropertiesOfType(checker.getTypeAtLocation(node.expression))
            .forEach(property =>
              property.declarations?.forEach(declaration =>
                usedProperties.add(declaration),
              ),
            );
        }
      });
      return sheet.properties.map(property => {
        const value = ts.isPropertyAssignment(property)
          ? unwrap(property.initializer)
          : undefined;
        const result = value && this.evaluator.evaluate(value);
        const entry: StyleSheetKey = {
          ...this.getPlace(property),
          key: getPropertyName(property) ?? shorten(property, 40),
          isStatic: result?.isStatic ?? false,
          isUsed: usedProperties.has(property),
          text: shorten(value ?? property, 400),
        };
        if (result?.isStatic) {
          entry.value = toPlain(result.values[0]);
          entry.equivalents = this.catalog.findEquivalents(result.values);
        } else {
          entry.reason = result?.reason ?? 'not a plain property';
        }
        return {
          entry,
          object:
            value && ts.isObjectLiteralExpression(value) ? value : undefined,
        };
      });
    });
  }

  private groupByValue(
    nodes: ts.ObjectLiteralExpression[],
  ): StyleAudit['repeatedStyles'] {
    const groups = new Map<string, {value: unknown; places: Place[]}>();
    nodes.forEach(node => {
      const result = this.evaluator.evaluate(node);
      const shape = result.isStatic ? getShape(result.values) : undefined;
      if (!result.isStatic || !shape || shape.size === 0) {
        return;
      }
      const key = getShapeText(shape);
      const group = groups.get(key) ?? {
        value: toPlain(result.values[0]),
        places: [],
      };
      group.places.push(this.getPlace(node));
      groups.set(key, group);
    });
    return [...groups.values()]
      .filter(({places}) => places.length > 1)
      .sort((a, b) => b.places.length - a.places.length);
  }

  private getStaticProperties(node: ts.ObjectLiteralExpression): string[] {
    return node.properties.flatMap(property =>
      ts.isPropertyAssignment(property) &&
      this.evaluator.evaluate(property.initializer).isStatic
        ? [shorten(property)]
        : [],
    );
  }

  private findRawColors(): RawColor[] {
    const [first] = this.cases;
    const themes = [
      ...new Map(
        this.cases.map(({themeName, theme}) => [themeName, theme]),
      ).values(),
    ];
    const describe = (text: string) => {
      const normal = text.toUpperCase();
      const isSame = (value: unknown) =>
        typeof value === 'string' && value.toUpperCase() === normal;
      return {
        colors: Object.keys(first.colors).filter(name =>
          isSame(first.colors[name]),
        ),
        themeKeys: Object.keys(first.theme).filter(name =>
          themes.every(theme => isSame(theme[name])),
        ),
      };
    };
    const result: RawColor[] = [];
    this.visitAll([...this.appFiles, ...this.styleFiles], node => {
      const file = this.usage.getPath(node.getSourceFile());
      if (file === `${STYLES_DIR}theme/colors.ts`) {
        return;
      }
      const add = (kind: RawColor['kind'], text: string) =>
        result.push({
          ...this.getPlace(node),
          kind,
          text,
          target: getTargetName(node),
          ...describe(text),
        });

      if (
        ts.isStringLiteralLike(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddleOrTemplateTail(node)
      ) {
        if (
          ts.isImportDeclaration(node.parent) ||
          ts.isLiteralTypeNode(node.parent)
        ) {
          return;
        }
        const {text} = node;
        (text.match(HEX_COLOR) ?? []).forEach(match => add('hex', match));
        (text.match(FUNCTION_COLOR) ?? []).forEach(match =>
          add(/^hsl/i.test(match) ? 'hsl' : 'rgb', match),
        );
        if (COLOR_NAMES.has(text) && COLOR_TARGET.test(getTargetName(node))) {
          add(text === 'transparent' ? 'transparent' : 'name', text);
        }
      }
      // `${color}33`: two digits of opacity behind a colour.
      if (
        ts.isTemplateExpression(node) &&
        node.head.text === '' &&
        node.templateSpans.length === 1 &&
        /^[0-9a-f]{2}$/i.test(node.templateSpans[0].literal.text)
      ) {
        add('alpha suffix', node.getText());
      }
      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.PlusToken &&
        ts.isStringLiteral(node.right) &&
        /^[0-9a-f]{2}$/i.test(node.right.text)
      ) {
        add('alpha suffix', node.getText());
      }
    });
    return result;
  }

  private findVariables(value: unknown): ValueMatch[] {
    const [first] = this.cases;
    return Object.keys(first.variables).flatMap(name => {
      const values = new Set(this.cases.map(({variables}) => variables[name]));
      return first.variables[name] === value
        ? [{name, isScaled: values.size > 1, kind: getVariableKind(name)}]
        : [];
    });
  }

  private findRawTypography(): RawTypography[] {
    const result: RawTypography[] = [];
    this.visitAll([...this.appFiles, ...this.styleFiles], node => {
      const file = this.usage.getPath(node.getSourceFile());
      if (
        file === `${STYLES_DIR}variables.ts` ||
        file.startsWith(`${STYLES_DIR}utils/FontUtils/`)
      ) {
        return;
      }
      let property: string | undefined;
      let value: ts.Expression | undefined;
      if (ts.isPropertyAssignment(node)) {
        property = getPropertyName(node);
        value = node.initializer;
      } else if (ts.isJsxAttribute(node) && node.initializer) {
        property = node.name.getText();
        value = ts.isJsxExpression(node.initializer)
          ? node.initializer.expression
          : (node.initializer as ts.Expression);
      } else if (
        (ts.isBindingElement(node) || ts.isParameter(node)) &&
        node.initializer
      ) {
        // `fontSize = 13` as the default of a prop.
        property = node.name.getText();
        value = node.initializer;
      }
      if (!property || !value || !TYPOGRAPHY_PROPERTY.test(property)) {
        return;
      }
      const name = property;
      findNumbers(value).forEach(({node: literal, value: number, isPartial}) =>
        result.push({
          ...this.getPlace(literal),
          property: name,
          text: isPartial ? shorten(value) : String(number),
          variables: isPartial ? [] : this.findVariables(number),
        }),
      );
      const visitText = (current: ts.Expression) => {
        const inner = unwrap(current);
        if (ts.isStringLiteralLike(inner)) {
          result.push({
            ...this.getPlace(inner),
            property: name,
            text: `'${inner.text}'`,
            variables: [],
          });
        } else if (ts.isConditionalExpression(inner)) {
          visitText(inner.whenTrue);
          visitText(inner.whenFalse);
        }
      };
      visitText(value);
    });
    return result;
  }

  /** Numbers in the style files (helper classes and themes aside) and in the given style objects of components. */
  private findRawNumbers(componentStyles: ts.ObjectLiteralExpression[]) {
    const result = new Map<ts.Node, RawNumber>();
    const collect = (root: ts.Node, area: RawNumber['area']) => {
      const visit = (node: ts.Node) => {
        if (ts.isPropertyAssignment(node)) {
          const property = getPropertyName(node);
          const group = property && getNumberGroup(property);
          if (property && group) {
            findNumbers(node.initializer).forEach(
              ({node: literal, value, isPartial}) =>
                result.set(literal, {
                  ...this.getPlace(literal),
                  area,
                  group,
                  property,
                  value,
                  isPartial,
                }),
            );
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(root);
    };
    this.styleFiles.forEach(file => {
      const name = this.usage.getPath(file);
      if (name === `${STYLES_DIR}index.ts`) {
        collect(file, 'index');
      } else if (/^src\/styles\/utils\/(index\.ts|generators\/)/.test(name)) {
        collect(file, 'styleUtils');
      }
    });
    componentStyles.forEach(node => collect(node, 'components'));
    return [...result.values()].sort(
      (a, b) => a.file.localeCompare(b.file) || a.line - b.line,
    );
  }

  private summarizeNumbers(numbers: RawNumber[]): NumberSummary[] {
    const summaries = new Map<number, NumberSummary>();
    numbers.forEach(({value, area, property}) => {
      const summary = summaries.get(value) ?? {
        value,
        index: 0,
        styleUtils: 0,
        components: 0,
        properties: {},
        helpers: this.findHelpers(value),
        variables: this.findVariables(value),
      };
      summary[area]++;
      summary.properties[property] = (summary.properties[property] ?? 0) + 1;
      summaries.set(value, summary);
    });
    const count = ({index, styleUtils, components}: NumberSummary) =>
      index + styleUtils + components;
    return [...summaries.values()].sort((a, b) => count(b) - count(a));
  }

  /** Helper classes that set one property to this number. */
  private findHelpers(value: number): string[] {
    return this.catalog.helpers.flatMap(({name, values: [style]}) => {
      const [entry, ...others] = Object.entries(style);
      return entry && others.length === 0 && entry[1] === value
        ? [`${name} (${entry[0]})`]
        : [];
    });
  }

  private findSystemImports(): SystemImport[] {
    const imports: SystemImport[] = [];
    this.appFiles.forEach(file => {
      file.statements.forEach(statement => {
        if (
          !ts.isImportDeclaration(statement) ||
          !statement.importClause ||
          statement.importClause.isTypeOnly
        ) {
          return;
        }
        const target = this.program.checker.getSymbolAtLocation(
          statement.moduleSpecifier,
        )?.valueDeclaration;
        if (!target || !ts.isSourceFile(target)) {
          return;
        }
        const targetFile = this.usage.getPath(target);
        if (!targetFile.startsWith(STYLES_DIR)) {
          return;
        }
        const {name, namedBindings} = statement.importClause;
        const names = name ? ['default'] : [];
        if (namedBindings && ts.isNamedImports(namedBindings)) {
          namedBindings.elements
            .filter(({isTypeOnly}) => !isTypeOnly)
            .forEach(element =>
              names.push((element.propertyName ?? element.name).text),
            );
        } else if (namedBindings) {
          names.push('*');
        }
        if (names.length > 0) {
          imports.push({
            ...this.getPlace(statement),
            module: getModuleName(targetFile, STYLES_DIR) || 'index',
            names,
          });
        }
      });
    });
    return imports;
  }
}

function main() {
  const cli = new CLI({
    namedArgs: {
      root: {
        description: 'Checkout to audit',
        default: process.cwd(),
        parse: (value: string) => path.resolve(value),
      },
      json: {
        description: 'File for the full result as JSON',
        required: false,
      },
      markdown: {
        description: 'File for the full lists as Markdown',
        required: false,
      },
    },
  });

  const {root, json, markdown} = cli.namedArgs;
  logInfo('Reading the style system and every file that uses it...');
  const audit = new StyleAuditor(root).run();
  const {summary, report} = writeStyleReport(audit);
  console.log(summary);
  if (json) {
    fs.writeFileSync(json, `${JSON.stringify(audit, null, 1)}\n`);
    logSuccess(`Wrote ${json}`);
  }
  if (markdown) {
    fs.writeFileSync(markdown, report);
    logSuccess(`Wrote ${markdown}`);
  }
}

if (require.main === module) {
  main();
}

export {StyleAuditor};
export type {
  InlineObject,
  Place,
  StyleAudit,
  StyleSheetKey,
  UnusedEntry,
  ValueMatch,
};
