#!/usr/bin/env bun
/* eslint-disable no-bitwise -- the TypeScript API keeps its flags in bit masks */
/**
 * Writes down the value of everything in the style system, to prove that a refactor changed none of them.
 *
 *   bun scripts/styles-migration/dumpStyles.ts --root=<checkout> --out=before.json
 *   bun scripts/styles-migration/dumpStyles.ts --compare before.json after.json
 *
 * The styles are evaluated for each theme on web (Chrome, Safari and Windows), iOS and Android, and at the device font scales 1, 1.35 and 3 (see
 * `STYLE_ENVIRONMENTS`), because a size from `variables.ts` can grow with the phone's text setting and a plain number can't.
 * A function is recorded by calling it with a fixed set of arguments made from its parameter types. The output has sorted keys and no dates or
 * paths, so two runs on one checkout give the same file.
 */
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import CLI from '../utils/CLI';
import {
  error as logError,
  info as logInfo,
  success as logSuccess,
} from '../utils/Logger';
import {AnimatedStub} from './utils/StyleLoader';
import {
  createStyleProgram,
  getDefaultExport,
  isStyleFunction,
} from '../utils/StyleUsage';
import type {StyleProgram} from '../utils/StyleUsage';
import {
  getHelperModules,
  loadStyleCases,
  toPlain,
  toText,
} from './utils/StyleValues';
import type {StyleCase, StyleObject} from './utils/StyleValues';

/** A value by the cases it holds in. The key is `all`, or a list of platforms, themes and `platform/theme` pairs. */
type ByCase = Record<string, unknown>;

/** A plain entry, or a function with its results by the arguments. */
type DumpEntry = ByCase | {signature: string; calls: Record<string, ByCase>};

type StyleDump = {
  /** The platforms and the font scale of each: `ios@1.35` at 1.35. */
  environments: Record<string, number>;
  themes: string[];
  stubbedPackages: string[];
  sections: Record<string, Record<string, DumpEntry>>;
};

/** Stand-ins for the two big arguments, replaced by the theme and the styles of the case at hand. */
const THEME = Symbol('theme');
const STYLES = Symbol('styles');

const NUMBERS = [0, 1, 10, 400];
const STRINGS = [
  '#F5C400',
  '#1F2329',
  'transparent',
  'rgba(0, 0, 0, 0.5)',
  '@A',
];

/** Calls with every combination of arguments up to this many, and one argument at a time beyond it. */
const MAX_CALLS = 256;

/** The same limit for the ways to fill an object that is one of the arguments. */
const MAX_OBJECTS = 24;

/** Types that contain themselves, like a list of styles in a list of styles, stop here. */
const MAX_DEPTH = 3;

/** An object type with more properties than this is a style or a class, not a list of parameters. */
const MAX_PARAMETER_PROPERTIES = 30;

/** What stands in for a style that a function takes and builds on. */
const STYLE_SAMPLES = [
  {},
  {
    backgroundColor: '#F5C400',
    borderRadius: 10,
    marginBottom: 1,
    marginTop: 10,
    paddingBottom: 10,
    paddingTop: 1,
    width: 400,
  },
];

function toArgumentText(value: unknown): string {
  return toText(
    value,
    new Map<unknown, string>([
      [THEME, '<theme>'],
      [STYLES, '<styles>'],
    ]),
  );
}

/** Sorted by text and without repeats, because the checker lists the members of a union in no fixed order. */
function sortSamples(samples: unknown[]): unknown[] {
  return [...new Map(samples.map(sample => [toArgumentText(sample), sample]))]
    .sort(([a], [b]) => (a < b ? -1 : Number(a > b)))
    .map(([, sample]) => sample);
}

/** Makes example arguments out of parameter types. */
class ArgumentSampler {
  private readonly checker: ts.TypeChecker;

  /** What `styles(theme)` returns. `ThemeStyles` stands for it, but the checker doesn't keep that name. */
  private readonly stylesType: ts.Type | undefined;

  constructor(checker: ts.TypeChecker, stylesType: ts.Type | undefined) {
    this.checker = checker;
    this.stylesType = stylesType;
  }

  public getCalls(signature: ts.Signature): unknown[][] {
    const comparedStrings = this.getComparedStrings(signature.declaration);
    const samples = signature.getParameters().map(parameter => {
      const declaration = parameter.valueDeclaration;
      const type = this.checker.getTypeOfSymbol(parameter);
      const isRest =
        !!declaration &&
        ts.isParameter(declaration) &&
        !!declaration.dotDotDotToken;
      const isOptional =
        !!declaration &&
        ts.isParameter(declaration) &&
        this.checker.isOptionalParameter(declaration);
      const values =
        type.flags & ts.TypeFlags.String
          ? sortSamples([...STRINGS, ...comparedStrings])
          : this.getSamples(type);
      return {
        isRest,
        values: isOptional ? sortSamples([...values, undefined]) : values,
      };
    });
    const isRest = samples.at(-1)?.isRest ?? false;
    return ArgumentSampler.combine(
      samples.map(({values}) => values),
      MAX_CALLS,
    ).map(call =>
      isRest ? [...call.slice(0, -1), ...(call.at(-1) as unknown[])] : call,
    );
  }

  /** Strings a function compares its arguments with, here or in a style function it calls. A `size: string` hides them from its type. */
  private getComparedStrings(
    declaration: ts.Node | undefined,
    seen = new Set<ts.Node>(),
  ): string[] {
    if (!declaration || seen.has(declaration)) {
      return [];
    }
    seen.add(declaration);
    const strings: string[] = [];
    const addString = (node: ts.Expression) => {
      const type = this.checker.getTypeAtLocation(node);
      if (type.isStringLiteral()) {
        strings.push(type.value);
      }
    };
    const visit = (node: ts.Node) => {
      if (ts.isCaseClause(node)) {
        addString(node.expression);
      } else if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
      ) {
        addString(node.left);
        addString(node.right);
      } else if (ts.isCallExpression(node)) {
        const callee = this.checker.getSymbolAtLocation(
          node.expression,
        )?.valueDeclaration;
        if (callee?.getSourceFile().fileName.includes('/src/styles/')) {
          strings.push(...this.getComparedStrings(callee, seen));
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(declaration);
    return strings;
  }

  /** All combinations, or each value once with the others at their first, second and last sample when that would be too many. */
  private static combine(lists: unknown[][], limit: number): unknown[][] {
    const count = lists.reduce((total, list) => total * list.length, 1);
    if (count <= limit) {
      return lists.reduce<unknown[][]>(
        (calls, list) =>
          calls.flatMap(call => list.map(value => [...call, value])),
        [[]],
      );
    }
    const bases = [0, 1, -1].map(position =>
      lists.map(list => list.at(position % list.length)),
    );
    return [
      ...bases,
      ...bases.flatMap(base =>
        lists.flatMap((list, index) =>
          list.map(value =>
            base.map((other, i) => (i === index ? value : other)),
          ),
        ),
      ),
    ];
  }

  private getSamples(type: ts.Type, depth = 0): unknown[] {
    if (depth > MAX_DEPTH) {
      return [undefined];
    }
    const alias = type.aliasSymbol?.getName();
    if (alias === 'ThemeColors') {
      return [THEME];
    }
    if (type === this.stylesType) {
      return [STYLES];
    }
    if (type.isUnion()) {
      return sortSamples(
        type.types.flatMap(part => this.getSamples(part, depth)),
      );
    }
    if (type.flags & ts.TypeFlags.TypeParameter) {
      const constraint = this.checker.getBaseConstraintOfType(type);
      return constraint ? this.getSamples(constraint, depth) : STYLE_SAMPLES;
    }
    if (type.isStringLiteral() || type.isNumberLiteral()) {
      return [type.value];
    }
    if (type.flags & ts.TypeFlags.BooleanLiteral) {
      return [this.checker.typeToString(type) === 'true'];
    }
    if (type.flags & ts.TypeFlags.Undefined) {
      return [undefined];
    }
    if (type.flags & ts.TypeFlags.Null) {
      return [null];
    }
    if (type.flags & ts.TypeFlags.Number) {
      return NUMBERS;
    }
    if (type.flags & ts.TypeFlags.TemplateLiteral) {
      return ['50%'];
    }
    if (type.flags & ts.TypeFlags.String) {
      return STRINGS;
    }
    if (type.flags & ts.TypeFlags.Object || type.isIntersection()) {
      return this.getObjectSamples(type, depth);
    }
    // `any` and `unknown`: a package whose types aren't loaded.
    return [undefined, 10, '#F5C400'];
  }

  private getObjectSamples(type: ts.Type, depth: number): unknown[] {
    const name = type.getSymbol()?.getName() ?? '';
    if (/^Animated(Value|Interpolation|Node|Props)?$|^Value$/.test(name)) {
      return [new AnimatedStub('sample')];
    }
    if (type.getCallSignatures().length > 0) {
      return [() => undefined];
    }
    if (this.checker.isArrayLikeType(type)) {
      const item = this.checker.getIndexTypeOfType(type, ts.IndexKind.Number);
      const items = item ? this.getSamples(item, depth + 1) : [];
      return [[], items.slice(0, 1), items];
    }
    const properties = this.checker.getPropertiesOfType(type);
    if (properties.length > MAX_PARAMETER_PROPERTIES) {
      const isStyle = properties.some(
        property => property.getName() === 'marginTop',
      );
      // A component or an element on the page: the code has to cope with it missing.
      return isStyle ? STYLE_SAMPLES : [null];
    }
    const samples = properties
      .map((property): [string, unknown[]] => {
        const values = this.getSamples(
          this.checker.getTypeOfSymbol(property),
          depth + 1,
        );
        return [
          property.getName(),
          property.flags & ts.SymbolFlags.Optional
            ? sortSamples([...values, undefined])
            : values,
        ];
      })
      .sort(([a], [b]) => (a < b ? -1 : 1));
    return sortSamples(
      ArgumentSampler.combine(
        samples.map(([, values]) => values),
        MAX_OBJECTS,
      ).map(values =>
        Object.fromEntries(
          samples.map(([key], index) => [key, values.at(index)]),
        ),
      ),
    );
  }
}

/** Puts the theme and the styles of a case where the samples left a place for them. */
function fillArgument(value: unknown, styleCase: StyleCase): unknown {
  if (value === THEME) {
    return styleCase.theme;
  }
  if (value === STYLES) {
    return styleCase.styles;
  }
  if (Array.isArray(value)) {
    return value.map(item => fillArgument(item, styleCase));
  }
  if (value && typeof value === 'object' && !(value instanceof AnimatedStub)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        fillArgument(item, styleCase),
      ]),
    );
  }
  return value;
}

/** Groups the cases that share a value under one label. */
function groupByCase(
  cases: StyleCase[],
  getValue: (styleCase: StyleCase) => unknown,
): ByCase {
  const groups = new Map<string, {value: unknown; labels: Set<string>}>();
  cases.forEach(styleCase => {
    const value = toPlain(
      getValue(styleCase),
      new Map<unknown, string>([
        [styleCase.theme, '<theme>'],
        [styleCase.styles, '<styles>'],
      ]),
    );
    const text = JSON.stringify(value);
    const group = groups.get(text) ?? {value, labels: new Set()};
    group.labels.add(styleCase.label);
    groups.set(text, group);
  });
  if (groups.size === 1) {
    return {all: [...groups.values()].at(0)?.value};
  }
  const themes = [...new Set(cases.map(({themeName}) => themeName))];
  const environments = [
    ...new Set(cases.map(({environment}) => environment.name)),
  ];
  return Object.fromEntries(
    [...groups.values()]
      .map(({value, labels}): [string, unknown] => {
        const names: string[] = [];
        const rest = new Set(labels);
        const take = (name: string, wanted: string[]) => {
          if (wanted.every(label => rest.has(label))) {
            names.push(name);
            wanted.forEach(label => rest.delete(label));
          }
        };
        themes.forEach(theme =>
          take(
            theme,
            environments.map(environment => `${environment}/${theme}`),
          ),
        );
        environments.forEach(environment =>
          take(
            environment,
            themes.map(theme => `${environment}/${theme}`),
          ),
        );
        return [[...names, ...rest].join(', '), value];
      })
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

/** What the function that a style file exports as default returns. */
function getReturnType(
  {program, checker, rootDir}: StyleProgram,
  file: string,
): ts.Type | undefined {
  const sourceFile = program.getSourceFile(path.join(rootDir, file));
  const root = sourceFile && getDefaultExport(sourceFile);
  return isStyleFunction(root)
    ? checker.getTypeAtLocation(root).getCallSignatures().at(0)?.getReturnType()
    : undefined;
}

/** The call signature of every member of an object type that has one. */
function getMemberSignatures(
  {checker}: StyleProgram,
  type: ts.Type | undefined,
): Map<string, ts.Signature> {
  const signatures = new Map<string, ts.Signature>();
  if (!type) {
    return signatures;
  }
  checker.getPropertiesOfType(type).forEach(property => {
    const [signature] = checker
      .getNonNullableType(checker.getTypeOfSymbol(property))
      .getCallSignatures();
    if (signature) {
      signatures.set(property.getName(), signature);
    }
  });
  return signatures;
}

/** Keeps a signature readable when the checker writes the whole type of the styles into it. */
function shorten(text: string): string {
  return text.length > 300 ? `${text.slice(0, 300)}...` : text;
}

function createDump(rootDir: string): StyleDump {
  const cases = loadStyleCases(rootDir);
  const program = createStyleProgram(rootDir, {
    patterns: ['src/styles/**/*.ts'],
    hasAllPackages: true,
  });
  const stylesType = getReturnType(program, 'src/styles/index.ts');
  const styleUtilsType = getReturnType(program, 'src/styles/utils/index.ts');
  const sampler = new ArgumentSampler(program.checker, stylesType);

  const dumpObject = (
    getObject: (styleCase: StyleCase) => StyleObject,
    signatures = new Map<string, ts.Signature>(),
  ): Record<string, DumpEntry> => {
    const names = [
      ...new Set(cases.flatMap(styleCase => Object.keys(getObject(styleCase)))),
    ].sort();
    return Object.fromEntries(
      names.map((name): [string, DumpEntry] => {
        const isFunction = cases.some(
          styleCase => typeof getObject(styleCase)[name] === 'function',
        );
        if (!isFunction) {
          return [
            name,
            groupByCase(cases, styleCase => getObject(styleCase)[name]),
          ];
        }
        const signature = signatures.get(name);
        const calls = signature ? sampler.getCalls(signature) : [[]];
        return [
          name,
          {
            signature: signature
              ? shorten(program.checker.signatureToString(signature))
              : '<unknown>',
            calls: Object.fromEntries(
              calls
                .map((call): [string, ByCase] => [
                  call.map(toArgumentText).join(', '),
                  groupByCase(cases, styleCase => {
                    const run = getObject(styleCase)[name] as (
                      ...args: unknown[]
                    ) => unknown;
                    try {
                      return run(
                        ...call.map(value => fillArgument(value, styleCase)),
                      );
                    } catch (error) {
                      return `<throws ${error instanceof Error ? error.name : String(error)}>`;
                    }
                  }),
                ])
                .sort(([a], [b]) => (a < b ? -1 : Number(a > b))),
            ),
          },
        ];
      }),
    );
  };

  const helpers = getHelperModules(rootDir);
  return {
    environments: Object.fromEntries(
      cases.map(({environment}) => [environment.name, environment.fontScale]),
    ),
    themes: [...new Set(cases.map(({themeName}) => themeName))],
    stubbedPackages: [
      ...new Set(cases.flatMap(({loader}) => [...loader.stubbedPackages])),
    ].sort(),
    sections: {
      variables: dumpObject(({variables}) => variables),
      colors: dumpObject(({colors}) => colors),
      sessionPaletteColors: dumpObject(
        ({sessionPaletteColors}) => sessionPaletteColors,
      ),
      theme: dumpObject(({theme}) => theme),
      styles: dumpObject(
        ({styles}) => styles,
        getMemberSignatures(program, stylesType),
      ),
      styleUtils: dumpObject(
        ({styleUtils}) => styleUtils,
        getMemberSignatures(program, styleUtilsType),
      ),
      helperModules: Object.fromEntries(
        helpers.map(module => [
          module,
          groupByCase(
            cases,
            ({loader}) => loader.load(`src/styles/utils/${module}`).default,
          ),
        ]),
      ),
    },
  };
}

/** Writes a value by its cases out in full: one value for each `platform/theme`. */
function expandCases(
  entry: ByCase,
  {environments, themes}: StyleDump,
): Map<string, string> {
  const expanded = new Map<string, string>();
  Object.entries(entry).forEach(([label, value]) => {
    const text = JSON.stringify(value);
    const names = new Set(label.split(', '));
    Object.keys(environments).forEach(environment =>
      themes.forEach(theme => {
        const pair = `${environment}/${theme}`;
        if (
          names.has('all') ||
          names.has(environment) ||
          names.has(theme) ||
          names.has(pair)
        ) {
          expanded.set(pair, text);
        }
      }),
    );
  });
  return expanded;
}

function isFunctionEntry(
  entry: DumpEntry,
): entry is {signature: string; calls: Record<string, ByCase>} {
  return typeof entry.signature === 'string' && 'calls' in entry;
}

/** Says at which font scales a difference shows. One that is missing at scale 1 is easy to overlook in the app. */
function describeScales(
  changed: string[],
  all: string[],
  {environments}: StyleDump,
): string {
  const getScales = (labels: string[]) =>
    [...new Set(labels.map(label => environments[label.split('/')[0]]))].sort(
      (a, b) => a - b,
    );
  const scales = getScales(changed);
  return scales.length === getScales(all).length
    ? 'at every font scale'
    : `only at font scale ${scales.join(' and ')}`;
}

/** The first case in which two entries differ, or undefined when they are the same everywhere. */
function findDifference(
  before: ByCase,
  after: ByCase,
  dumps: [StyleDump, StyleDump],
): string | undefined {
  const old = expandCases(before, dumps[0]);
  const current = expandCases(after, dumps[1]);
  const changed = [...old.keys()].filter(
    label => current.has(label) && current.get(label) !== old.get(label),
  );
  if (changed.length === 0) {
    return undefined;
  }
  const [first] = changed;
  const cases = changed.length === old.size ? 'every case' : changed.join(', ');
  return `${describeScales(changed, [...old.keys()], dumps[0])}, in ${cases}: ${old.get(first)} -> ${current.get(first)}`;
}

/** Prints what was removed, added and changed. Returns whether a value that is in both dumps changed. */
function compareDumps(before: StyleDump, after: StyleDump): boolean {
  let hasChanges = false;
  const sections = [
    ...new Set([
      ...Object.keys(before.sections),
      ...Object.keys(after.sections),
    ]),
  ];
  sections.forEach(section => {
    const old = before.sections[section] ?? {};
    const current = after.sections[section] ?? {};
    const removed = Object.keys(old).filter(key => !(key in current));
    const added = Object.keys(current).filter(key => !(key in old));
    const changed: string[] = [];
    const notes: string[] = [];
    let compared = 0;
    Object.keys(old)
      .filter(key => key in current)
      .forEach(key => {
        const [a, b] = [old[key], current[key]];
        compared++;
        if (isFunctionEntry(a) !== isFunctionEntry(b)) {
          changed.push(
            `${key}: ${isFunctionEntry(a) ? 'was a function' : 'is a function now'}`,
          );
          return;
        }
        if (!isFunctionEntry(a) || !isFunctionEntry(b)) {
          const difference = findDifference(a as ByCase, b as ByCase, [
            before,
            after,
          ]);
          if (difference) {
            changed.push(`${key} ${difference}`);
          }
          return;
        }
        const calls = Object.keys(a.calls);
        const shared = calls.filter(call => call in b.calls);
        shared.forEach(call => {
          const difference = findDifference(a.calls[call], b.calls[call], [
            before,
            after,
          ]);
          if (difference) {
            changed.push(`${key}(${call}) ${difference}`);
          }
        });
        if (shared.length < calls.length) {
          notes.push(
            `${key}: only ${shared.length} of ${calls.length} calls can be compared, its parameters changed from ${a.signature} to ${b.signature}`,
          );
        }
      });
    console.log(
      `\n${section}: ${compared} compared, ${changed.length} changed, ${removed.length} removed, ${added.length} added`,
    );
    const print = (title: string, lines: string[]) => {
      if (lines.length > 0) {
        console.log(`  ${title}:`);
        lines.forEach(line => console.log(`    ${line}`));
      }
    };
    print('Changed', changed);
    print('Compared in part', notes);
    print('Removed', removed);
    print('Added', added);
    hasChanges ||= changed.length > 0 || notes.length > 0;
  });
  return hasChanges;
}

function readDump(file: string): StyleDump {
  // The compiler numbers its symbols anew in every run, and the numbers get into the names of properties such as `__@toStringTag@1125`.
  const text = fs.readFileSync(file, 'utf8').replace(/(__@\w+)@\d+/g, '$1');
  return JSON.parse(text) as StyleDump;
}

function main() {
  const cli = new CLI({
    flags: {
      compare: {
        description: 'Compare two dumps instead of writing one',
      },
    },
    namedArgs: {
      root: {
        description: 'Checkout to evaluate',
        default: process.cwd(),
        parse: (value: string) => path.resolve(value),
      },
      out: {
        description: 'File to write the dump to (default: only a summary)',
        required: false,
      },
    },
    positionalArgs: [
      {
        name: 'files',
        description: 'The dumps before and after, for --compare',
        variadic: true,
        default: [],
      },
    ],
  });

  if (cli.flags.compare) {
    const [before, after] = cli.positionalArgs.files as string[];
    if (!before || !after) {
      logError('--compare needs two files: the dump before and the one after.');
      process.exit(1);
    }
    if (compareDumps(readDump(before), readDump(after))) {
      logError('Some values changed.');
      process.exit(1);
    }
    logSuccess('Every key that is in both dumps has the same values.');
    return;
  }

  const {root, out} = cli.namedArgs;
  const dump = createDump(root);
  Object.entries(dump.sections).forEach(([section, entries]) => {
    const functions = Object.values(entries).filter(isFunctionEntry);
    const calls = functions.reduce(
      (count, entry) => count + Object.keys(entry.calls).length,
      0,
    );
    logInfo(
      `${section}: ${Object.keys(entries).length} entries${functions.length > 0 ? `, ${functions.length} of them functions with ${calls} calls` : ''}`,
    );
  });
  if (out) {
    fs.writeFileSync(out, `${JSON.stringify(dump, null, 1)}\n`);
    logSuccess(`Wrote ${out}`);
  }
}

if (require.main === module) {
  main();
}

export {compareDumps, createDump};
export type {StyleDump};
