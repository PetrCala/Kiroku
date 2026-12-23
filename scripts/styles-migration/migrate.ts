#!/usr/bin/env bun
/**
 * Moves Kiroku's styles into the form that `docs/styles.md` describes, one step at a time:
 *
 *   bun scripts/styles-migration/migrate.ts comments|split|merge|tokens|localSheets|inline
 *
 * The README next to this file has the order of commands. A step changes only what `migrationData.ts` lists, prints what it couldn't change
 * (exit code 1), and does nothing the second time.
 */
import {spawnSync} from 'child_process';
import path from 'path';
import type {TupleToUnion} from 'type-fest';
import ts from 'typescript';
import CLI from '../utils/CLI';
import {
  error as logError,
  info as logInfo,
  success as logSuccess,
} from '../utils/Logger';
import StyleUsage, {createStyleProgram, unwrap} from '../utils/StyleUsage';
import {
  COMMENT_PATCHES,
  DEAD_FONTS,
  DEAD_TYPES,
  FONT_FILES,
  GENERAL_KEYS,
  LOCAL_SHEETS,
  MERGES,
  MERGE_PATCHES,
  PLAIN_STYLES,
  SHEET_IMPORTS,
  SHEET_INSERTIONS,
  SHEET_PATCHES,
  SHEET_STYLES,
  SHEET_UNUSED,
  SPLIT_IMPORTS,
  SPLIT_PATCHES,
  TOKEN_IMPORTS,
  TOKEN_INSERTIONS,
  TOKEN_PATCHES,
  TOKEN_STYLES,
  TOKEN_UNUSED,
  TOKEN_VALUES,
} from './migrationData';
import type {
  ImportSpec,
  Insertion,
  LocalSheet,
  Patch,
  StyleValue,
} from './migrationData';
import {
  addImport,
  countUses,
  removeUnusedHooks,
  removeUnusedImports,
} from './utils/imports';
import {isFunctionNode, shorten} from './utils/StyleExpressions';
import InlineStyles from './utils/InlineStyles';
import replaceReference, {getCommentLines} from './utils/references';
import type {Outcome} from './utils/references';
import SourceEditor from './utils/SourceEditor';
import getStyleBlocks, {
  STYLE_INDEX,
  findStyleObject,
} from './utils/StyleIndexEditor';
import type {StyleBlock} from './utils/StyleIndexEditor';
import {loadStyleCases, toText} from './utils/StyleValues';
import type {StyleObject} from './utils/StyleValues';

const ROOT = path.resolve(__dirname, '../..');
const STEPS = [
  'comments',
  'split',
  'merge',
  'tokens',
  'localSheets',
  'inline',
] as const;
type Step = TupleToUnion<typeof STEPS>;

/** Names that a step can leave without a use, checked in every file with a local sheet. */
const IMPORTS_TO_CHECK = [
  'FontUtils',
  'ImageStyle',
  'PressableStateCallbackType',
  'StyleSheet',
  'TextStyle',
  'ViewStyle',
  'colors',
  'useTheme',
  'variables',
];

const STATIC_FOOTER = '  }) satisfies StaticStyles;';

/** The name a node may refer to a style by. */
function getReferredName(node: ts.Node): string | undefined {
  if (ts.isPropertyAccessExpression(node)) {
    return node.name.text;
  }
  if (ts.isStringLiteral(node)) {
    return node.text;
  }
  return ts.isBindingElement(node)
    ? (node.propertyName ?? node.name).getText()
    : undefined;
}

class StyleMigration {
  private readonly editors = new Map<string, SourceEditor>();

  private readonly problems: string[] = [];

  private readonly lists: string[] = [];

  /** Places that lint doesn't report, for information. */
  private readonly others: string[] = [];

  run(step: Step): boolean {
    this[step]();
    this.editors.forEach(editor => editor.save());
    const changed = [...this.editors.values()].filter(
      editor => editor.isChanged,
    );
    if (changed.length > 0) {
      const {status, stderr} = spawnSync(
        'bun',
        [
          'fmt',
          '--no-script',
          '--ignore-unknown',
          ...changed.map(({filePath}) => filePath),
        ],
        {cwd: ROOT, encoding: 'utf8'},
      );
      if (status !== 0) {
        this.problems.push(`bun fmt failed: ${stderr}`);
      }
    }
    logInfo(
      changed.length > 0
        ? `Changed ${changed.length} files:\n${changed.map(({name}) => `  ${name}`).join('\n')}`
        : 'Nothing left to change.',
    );
    if (this.lists.length > 0) {
      logInfo(
        `Lists of styles where one style stood. Check that the component takes a list:\n${this.lists.map(item => `  ${item}`).join('\n')}`,
      );
    }
    if (this.others.length > 0) {
      logInfo(
        `Not converted, and lint doesn't ask for it (${this.others.length}):\n${this.others.map(item => `  ${item}`).join('\n')}`,
      );
    }
    if (this.problems.length > 0) {
      logError(
        `Not done (${this.problems.length}):\n${this.problems.map(item => `  ${item}`).join('\n')}`,
      );
      return false;
    }
    logSuccess(`${step} is done.`);
    return true;
  }

  private getEditor(file: string): SourceEditor {
    let editor = this.editors.get(file);
    if (!editor) {
      editor = new SourceEditor(ROOT, file);
      this.editors.set(file, editor);
    }
    return editor;
  }

  // ------------------------------------------------------------- the steps

  private comments(): void {
    this.patch(COMMENT_PATCHES);
    FONT_FILES.forEach(file => this.removeFonts(file));
    const types = this.getEditor(DEAD_TYPES.file);
    const names = DEAD_TYPES.names.join('|');
    types.text = types.text
      .replace(new RegExp(`^type (${names}) = .*;\\n`, 'gm'), '')
      .replace(new RegExp(`^ {2}(${names}),\\n`, 'gm'), '');
    types.apply();
  }

  private split(): void {
    const editor = this.getEditor(STYLE_INDEX);
    this.createStyleObjects(editor);
    const isPlain = new Map(
      PLAIN_STYLES.flatMap(({keys}) => keys.map(key => [key, true])),
    );
    this.moveBlocks(editor, 'dynamicStyles', ({property}) => {
      const value = ts.isPropertyAssignment(property)
        ? unwrap(property.initializer)
        : property;
      return (
        ts.isArrowFunction(value) ||
        ts.isFunctionExpression(value) ||
        ts.isMethodDeclaration(value)
      );
    });
    this.moveBlocks(editor, 'plainStyles', ({name}) => isPlain.has(name));
    this.patch(SPLIT_PATCHES);
    this.import(SPLIT_IMPORTS);
  }

  private merge(): void {
    const editor = this.getEditor(STYLE_INDEX);
    const blocks = this.getBlocks(editor);
    const cases = loadStyleCases(ROOT);
    const isSame = (from: string, to: string[]) =>
      cases.every(({styles}) => {
        const merged = Object.assign(
          {},
          ...to.map(key => styles[key] as StyleObject),
        ) as StyleObject;
        return toText(styles[from]) === toText(merged);
      });

    /** What each old name becomes. */
    const targets = new Map<string, {to: string[]; comment?: string[]}>();
    MERGES.forEach(({from, to, isNew, comment}) => {
      const present = from.filter(key => blocks.has(key));
      if (present.length === 0) {
        return;
      }
      const missing = isNew ? [] : to.filter(key => !(key in cases[0].styles));
      if (missing.length > 0) {
        this.problems.push(`${from.join(', ')}: ${missing.join(', ')} is gone`);
        return;
      }
      const model =
        isNew && !blocks.has(to[0]) ? [present[0]] : /* an earlier run */ to;
      present.forEach((key, index) => {
        if (!isSame(key, model)) {
          this.problems.push(`${key} isn't the same as ${model.join(' + ')}`);
          return;
        }
        const block = blocks.get(key);
        if (!block) {
          return;
        }
        targets.set(key, {
          to,
          comment:
            comment === 'use' ? getCommentLines(block.comment) : undefined,
        });
        if (isNew && index === 0 && model[0] === key) {
          const {name} = block.property as ts.PropertyAssignment;
          editor.replace(name.getStart(), name.end, to[0]);
        } else if (comment === 'stay') {
          editor.replace(
            block.end - block.code.length - 1 - 4,
            block.end + 1,
            '',
          );
        } else {
          if (block.comment && comment !== 'use' && comment !== 'drop') {
            this.problems.push(`${key} had a comment: say what happens to it`);
          }
          editor.replace(block.start, block.end, '');
        }
      });
    });
    if (targets.size > 0) {
      const program = createStyleProgram(ROOT);
      const usage = new StyleUsage(program);
      const hasComment = new Set<string>();
      program.files.forEach(sourceFile => {
        this.replaceStyles(
          {usage, checker: program.checker, sourceFile},
          targets,
          hasComment,
        );
      });
    }
    this.editors.forEach(item => item.apply());
    this.patch(MERGE_PATCHES);
  }

  private tokens(): void {
    this.insert(TOKEN_INSERTIONS);
    this.patch(TOKEN_PATCHES);
    this.setValues(TOKEN_VALUES);
    this.import(TOKEN_IMPORTS);
    TOKEN_STYLES.forEach(({key, text}) => this.addStyle(key, text));
    Object.entries(TOKEN_UNUSED).forEach(([file, names]) =>
      removeUnusedImports(this.getEditor(file), names),
    );
  }

  private localSheets(): void {
    this.insert(SHEET_INSERTIONS);
    LOCAL_SHEETS.forEach(sheet => this.moveSheet(sheet));
    this.patch(SHEET_PATCHES);
    this.import(SHEET_IMPORTS);
    SHEET_STYLES.forEach(({key, text}) => this.addStyle(key, text));
    Object.entries(SHEET_UNUSED).forEach(([file, names]) =>
      removeUnusedImports(this.getEditor(file), names),
    );
    if (
      /\bStyleSheet\b/.test(this.getEditor(STYLE_INDEX).text) &&
      !/import \{[^}]*StyleSheet/.test(this.getEditor(STYLE_INDEX).text)
    ) {
      this.problems.push(`${STYLE_INDEX}: run split first`);
    }
    this.reportOtherSheets();
  }

  /** Replaces inline objects by helper classes. What is left needs a style of its own, and that takes a name. */
  private inline(): void {
    const program = createStyleProgram(ROOT);
    const usage = new StyleUsage(program);
    const styles = new InlineStyles(
      program,
      usage,
      loadStyleCases(ROOT),
      GENERAL_KEYS,
    );
    const components = new Map<string, Map<ts.Node, string>>();
    styles.find().forEach(({file, node, keys, reason, isDirect}) => {
      const place = `${file}:${usage.getLine(node)} ${shorten(node)}`;
      if (!keys) {
        const isAllowed = /eslint-disable-next-line no-restricted-syntax/.test(
          node.getSourceFile().text.slice(node.getFullStart() - 400, node.end),
        );
        if (!isAllowed) {
          (isDirect ? this.problems : this.others).push(`${place}: ${reason}`);
        }
        return;
      }
      const functions = components.get(file) ?? new Map<ts.Node, string>();
      components.set(file, functions);
      const owner = isDirect
        ? StyleMigration.getStylesName(node, functions)
        : null;
      if (!owner) {
        this.others.push(`${place}: the same as ${keys.join(' + ')}`);
        return;
      }
      this.note(
        replaceReference(this.getEditor(file), {
          node,
          references: keys.map(key => `${owner}.${key}`),
        }),
      );
    });
    components.forEach((functions, file) => {
      if (functions.size === 0) {
        return;
      }
      const editor = this.getEditor(file);
      const needsImport = StyleMigration.insertHooks(editor, functions);
      editor.apply();
      if (needsImport) {
        addImport(editor, 'useThemeStyles', '@hooks/useThemeStyles');
      }
      removeUnusedHooks(editor, ['useTheme']);
      removeUnusedImports(editor, ['useTheme', 'variables']);
    });
  }

  // ------------------------------------------------------- texts and values

  private patch(patches: Patch[]): void {
    patches.forEach(({file, find, replace, count = 1, when = ''}) => {
      const editor = this.getEditor(file);
      if (!editor.text.includes(when)) {
        return;
      }
      const found = editor.text.split(find).length - 1;
      const isInReplacement = replace.includes(find);
      const isDone =
        replace !== '' && editor.text.split(replace).length - 1 >= count;
      if (found === count && !(isInReplacement && isDone)) {
        editor.text = editor.text.split(find).join(replace);
        editor.apply();
      } else if (found > 0 && !isDone) {
        this.problems.push(
          `${file}: ${found} places instead of ${count} hold ${JSON.stringify(find.slice(0, 80))}`,
        );
      } else if (found === 0 && !isDone && replace !== '') {
        // A later step or the formatter may have changed the text again, which is fine when the old one is gone.
        const isKnown = replace
          .split(/\s+/)
          .filter(word => /^[\w.]{12,}/.test(word))
          .every(word => editor.text.includes(word.replace(/[^\w.].*$/, '')));
        if (!isKnown) {
          this.problems.push(
            `${file} doesn't hold ${JSON.stringify(find.slice(0, 80))}`,
          );
        }
      }
    });
  }

  private insert(insertions: Insertion[]): void {
    insertions.forEach(({file, before, text}) => {
      const editor = this.getEditor(file);
      // Done when one of its entries is there. Others may have gone again since.
      const names = [...text.matchAll(/^\s*(?:const )?(\w+)(?::| =)/gm)];
      const isDone = names.some(([, name]) =>
        new RegExp(`^\\s*(?:const )?${name}(?::| =)`, 'm').test(editor.text),
      );
      if (isDone || editor.text.includes(text.trim())) {
        return;
      }
      const parts = editor.text.split(before);
      if (parts.length !== 2) {
        this.problems.push(
          `${file}: no single place for ${JSON.stringify(text.trim().slice(0, 80))}`,
        );
        return;
      }
      editor.text = parts.join(`${text}${before}`);
      editor.apply();
    });
  }

  private import(imports: ImportSpec[]): void {
    imports.forEach(({file, name, from}) => {
      const editor = this.getEditor(file);
      const names = name.match(/\w+/g) ?? [];
      // A later step may have moved what needed the import.
      if (names.some(item => countUses(editor.sourceFile, item) > 0)) {
        addImport(editor, name, from);
      }
    });
  }

  private setValues(values: StyleValue[]): void {
    const editor = this.getEditor(STYLE_INDEX);
    const blocks = this.getBlocks(editor);
    values.forEach(([key, propertyName, from, to]) => {
      const block = blocks.get(key);
      if (!block) {
        this.problems.push(`${key} is gone from ${STYLE_INDEX}`);
        return;
      }
      let value: ts.Expression | undefined;
      const visit = (node: ts.Node) => {
        if (
          ts.isPropertyAssignment(node) &&
          node !== block.property &&
          node.name.getText() === propertyName
        ) {
          value ??= node.initializer;
        }
        ts.forEachChild(node, visit);
      };
      visit(block.property);
      const text = value?.getText();
      if (value && text === from) {
        editor.replace(value.getStart(), value.end, to);
      } else if (text !== to) {
        this.problems.push(`${key}.${propertyName} is ${text}, not ${from}`);
      }
    });
    editor.apply();
  }

  private removeFonts(file: string): void {
    const editor = this.getEditor(file);
    const visit = (node: ts.Node) => {
      if (
        ts.isPropertyAssignment(node) &&
        DEAD_FONTS.includes(node.name.getText())
      ) {
        const start = editor.getLineStart(node.getStart());
        const end = editor.getLineEnd(node.end);
        // Alone in its group: one of the blank lines around it goes too.
        const isGroup =
          /(\{|\n)\n$/.test(editor.text.slice(0, start)) &&
          editor.text.charAt(end) === '\n';
        editor.replace(start, isGroup ? end + 1 : end, '');
        return;
      }
      ts.forEachChild(node, visit);
    };
    visit(editor.sourceFile);
    editor.apply();
    editor.text = editor.text.replace(
      new RegExp(`^ {2}\\| '(${DEAD_FONTS.join('|')})'(;?)\\n`, 'gm'),
      (_, name: string, end: string) => (end ? ';\n' : ''),
    );
    editor.text = editor.text.replace(/\n;\n/, ';\n');
    editor.apply();
  }

  // ------------------------------------------------------ the style objects

  private getBlocks(editor: SourceEditor): Map<string, StyleBlock> {
    return new Map(
      ['styles', 'staticStyles', 'dynamicStyles', 'plainStyles'].flatMap(
        name => {
          const object = findStyleObject(editor.sourceFile, name);
          return object
            ? getStyleBlocks(editor, object.literal).map(
                block => [block.name, block] as const,
              )
            : [];
        },
      ),
    );
  }

  /** Turns `styles` into the four functions, with everything still in `staticStyles`. */
  private createStyleObjects(editor: SourceEditor): void {
    if (findStyleObject(editor.sourceFile, 'staticStyles')) {
      return;
    }
    const object = findStyleObject(editor.sourceFile, 'styles');
    const types = editor.sourceFile.statements.find(
      statement =>
        ts.isTypeAliasDeclaration(statement) &&
        statement.name.text === 'Styles',
    );
    if (!object || !types) {
      this.problems.push(`${STYLE_INDEX}: no \`styles\` or no \`Styles\` type`);
      return;
    }
    const {statement, literal} = object;
    const name = object.arrow.parent as ts.VariableDeclaration;
    editor.replace(
      types.getStart(),
      types.end,
      `type StyleObject =
  ViewStyle | TextStyle | ImageStyle | OfflineFeedbackStyle;

type StyleFunction = (
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ...args: any[]
) => ViewStyle | TextStyle | ImageStyle | AnchorPosition | CustomPickerStyle;

type StaticStyles = Record<string, StyleObject>;
type DynamicStyles = Record<string, StyleFunction>;
type Styles = Record<string, StyleObject | StyleFunction>;`,
    );
    editor.replace(name.name.getStart(), name.name.end, 'staticStyles');
    editor.replace(
      object.arrow.body.getStart(),
      literal.getStart() + 1,
      'StyleSheet.create({',
    );
    editor.replace(
      literal.end - 1,
      statement.end,
      '}) satisfies StaticStyles;',
    );
    editor.replace(
      statement.end,
      statement.end,
      `

const dynamicStyles = (theme: ThemeColors) =>
  ({
  }) satisfies DynamicStyles;

// Styles that can't go through StyleSheet.create. Each group says why.
const plainStyles = (theme: ThemeColors) =>
  ({
  }) satisfies Styles;

const styles = (theme: ThemeColors) =>
  ({
    ...staticStyles(theme),
    ...dynamicStyles(theme),
    ...plainStyles(theme),
  }) satisfies Styles;`,
    );
    editor.apply();
    addImport(editor, '{StyleSheet}', 'react-native');
  }

  private moveBlocks(
    editor: SourceEditor,
    target: 'dynamicStyles' | 'plainStyles',
    shouldMove: (block: StyleBlock) => boolean,
  ): void {
    const from = findStyleObject(editor.sourceFile, 'staticStyles');
    const to = findStyleObject(editor.sourceFile, target);
    if (!from || !to) {
      return;
    }
    const moved = getStyleBlocks(editor, from.literal).filter(shouldMove);
    if (moved.length === 0) {
      return;
    }
    const texts = new Map(
      moved.map(block => [block.name, `${block.comment}    ${block.code}\n`]),
    );
    moved.forEach(({start, end}) => editor.replace(start, end, ''));
    const isEmpty = to.literal.properties.length === 0;
    const end = editor.getLineStart(to.literal.end);
    const parts =
      target === 'dynamicStyles'
        ? [...texts.values()]
        : PLAIN_STYLES.flatMap(({comment, keys}) =>
            keys
              .filter(key => texts.has(key))
              .map((key, index) => {
                const reason =
                  index === 0
                    ? comment.map(line => `    // ${line}\n`).join('')
                    : '';
                // Two comments in a row need the blank line between them.
                const gap = reason && texts.get(key)?.startsWith('    //');
                return `${reason}${gap ? '\n' : ''}${texts.get(key)}`;
              }),
          );
    editor.replace(end, end, `${isEmpty ? '' : '\n'}${parts.join('\n')}`);
    editor.apply();
  }

  /** Adds a style at the end of `staticStyles`. */
  private addStyle(key: string, text: string): void {
    const editor = this.getEditor(STYLE_INDEX);
    if (this.getBlocks(editor).has(key)) {
      return;
    }
    const position = editor.text.indexOf(STATIC_FOOTER);
    if (position < 0) {
      this.problems.push(`${STYLE_INDEX}: run split before adding ${key}`);
      return;
    }
    editor.replace(position, position, `\n${text}`);
    editor.apply();
  }

  // ------------------------------------------------------------- components

  private note({problem, list}: Outcome): void {
    if (problem) {
      this.problems.push(problem);
    }
    if (list) {
      this.lists.push(list);
    }
  }

  private replaceStyles(
    {
      usage,
      checker,
      sourceFile,
    }: {
      usage: StyleUsage;
      checker: ts.TypeChecker;
      sourceFile: ts.SourceFile;
    },
    targets: Map<string, {to: string[]; comment?: string[]}>,
    hasComment: Set<string>,
  ): void {
    const file = usage.getPath(sourceFile);
    const replacements: Array<{start: number; name: string}> = [];
    const visit = (node: ts.Node) => {
      const name = getReferredName(node);
      if (name && targets.has(name)) {
        if (ts.isPropertyAccessExpression(node)) {
          const type = checker.getTypeAtLocation(node.expression);
          if (usage.getStyleObjectName(type) === 'index') {
            replacements.push({start: node.getStart(), name});
          }
        } else if (name !== 'avatar') {
          this.problems.push(
            `${file}:${usage.getLine(node)} names ${name} without \`styles.\``,
          );
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
    if (replacements.length === 0) {
      return;
    }
    const editor = this.getEditor(file);
    const starts = new Map(replacements.map(({start, name}) => [start, name]));
    const replace = (node: ts.Node) => {
      const name = starts.get(node.getStart());
      if (
        name !== undefined &&
        ts.isPropertyAccessExpression(node) &&
        node.name.text === name
      ) {
        const target = targets.get(name);
        const owner = node.expression.getText();
        const isFirst = !hasComment.has(name);
        hasComment.add(name);
        this.note(
          replaceReference(editor, {
            node,
            references: (target?.to ?? []).map(key => `${owner}.${key}`),
            comment: isFirst ? target?.comment : undefined,
          }),
        );
        return;
      }
      ts.forEachChild(node, replace);
    };
    replace(editor.sourceFile);
  }

  private moveSheet(sheet: LocalSheet): void {
    const {file, before = [], after = [], constants = []} = sheet;
    const editor = this.getEditor(file);
    if (!StyleMigration.findSheet(editor, sheet.sheet)) {
      return;
    }
    this.patch(before.map(patch => ({...patch, file})));
    const found = StyleMigration.findSheet(editor, sheet.sheet);
    if (!found) {
      return;
    }
    const {statement, literal} = found;
    const properties = new Map(
      getStyleBlocks(editor, literal).map(block => [block.name, block]),
    );
    const unknown = [...properties.keys()].filter(
      key => !(key in sheet.styles),
    );
    if (unknown.length > 0) {
      this.problems.push(
        `${file}: ${sheet.sheet} has styles that aren't in the table: ${unknown.join(', ')}`,
      );
      return;
    }

    const functions = new Map<ts.Node, string>();
    const uses = this.getSheetUses(editor, sheet.sheet, statement);
    const withComment = new Set<string>();
    uses.forEach(node => {
      const name = node.name.text;
      const style = sheet.styles[name];
      const owner = StyleMigration.getStylesName(node, functions);
      if (!owner) {
        this.problems.push(
          `${file}:${editor.getLine(node.getStart())} ${node.getText()} is used outside a component`,
        );
        return;
      }
      const block = properties.get(name);
      const shouldComment =
        style.commentRule === 'use' && !withComment.has(name) && !!block;
      withComment.add(name);
      this.note(
        replaceReference(editor, {
          node,
          references: (style.use ?? [style.to ?? name]).map(
            key => `${owner}.${key}`,
          ),
          comment: shouldComment ? getCommentLines(block.comment) : undefined,
        }),
      );
      if (style.colors) {
        this.takeColors(editor, node, style.colors);
      }
    });
    const needsImport = StyleMigration.insertHooks(editor, functions);
    StyleMigration.removeStatement(editor, statement);
    const texts = Object.entries(sheet.styles).flatMap(([name, {to}]) => {
      const block = properties.get(name);
      return to && block
        ? [{key: to, text: StyleMigration.getStyleText(block, sheet, name)}]
        : [];
    });
    editor.apply();
    constants.forEach(name => {
      const constant = editor.sourceFile.statements.find(
        item =>
          ts.isVariableStatement(item) &&
          item.declarationList.declarations[0].name.getText() === name,
      );
      if (constant) {
        StyleMigration.removeStatement(editor, constant);
      }
    });
    editor.apply();
    if (needsImport) {
      addImport(editor, 'useThemeStyles', '@hooks/useThemeStyles');
    }
    this.patch(after.map(patch => ({...patch, file})));
    removeUnusedHooks(editor, ['useTheme']);
    removeUnusedImports(editor, IMPORTS_TO_CHECK);
    texts.forEach(({key, text}) => this.addSharedStyle(key, text, file));
  }

  private addSharedStyle(key: string, text: string, file: string): void {
    const editor = this.getEditor(STYLE_INDEX);
    const existing = this.getBlocks(editor).get(key);
    if (!existing) {
      this.addStyle(key, text);
      return;
    }
    const normalize = (value: string) => value.replace(/\s+/g, '');
    if (!normalize(text).endsWith(normalize(existing.code))) {
      this.problems.push(
        `${file}: its ${key} differs from the one in ${STYLE_INDEX}`,
      );
    }
  }

  /** Every `sheet.name` in a file, apart from the sheet itself. */
  private getSheetUses(
    editor: SourceEditor,
    sheet: string,
    statement: ts.Statement,
  ): ts.PropertyAccessExpression[] {
    const uses: ts.PropertyAccessExpression[] = [];
    const visit = (node: ts.Node) => {
      if (node === statement) {
        return;
      }
      if (ts.isIdentifier(node) && node.text === sheet) {
        const {parent} = node;
        if (
          ts.isPropertyAccessExpression(parent) &&
          parent.expression === node
        ) {
          uses.push(parent);
        } else if (!(
          ts.isPropertyAccessExpression(parent) && parent.name === node
        )) {
          this.problems.push(
            `${editor.name}:${editor.getLine(node.getStart())} uses ${sheet} as a whole`,
          );
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(editor.sourceFile);
    return uses;
  }

  /** Takes colours that are the same on every render out of the inline object after a style. */
  private takeColors(
    editor: SourceEditor,
    node: ts.PropertyAccessExpression,
    colors: Record<string, string>,
  ): void {
    const {parent} = node;
    const inline = ts.isArrayLiteralExpression(parent)
      ? parent.elements
          .slice(parent.elements.indexOf(node))
          .find(ts.isObjectLiteralExpression)
      : undefined;
    const taken = (inline?.properties ?? []).filter(property => {
      const name = property.name?.getText() ?? '';
      if (!(name in colors)) {
        return false;
      }
      const value = ts.isPropertyAssignment(property)
        ? property.initializer.getText()
        : name;
      return value === `theme.${colors[name]}` || value === colors[name];
    });
    if (
      !inline ||
      !ts.isArrayLiteralExpression(parent) ||
      taken.length !== Object.keys(colors).length
    ) {
      this.problems.push(
        `${editor.name}:${editor.getLine(node.getStart())} ${node.getText()} doesn't have the colours of the table next to it`,
      );
      return;
    }
    const kept = inline.properties.filter(
      property => !taken.includes(property),
    );
    if (kept.length > 0) {
      editor.replace(
        inline.getStart(),
        inline.end,
        `{${kept.map(property => property.getText()).join(', ')}}`,
      );
      return;
    }
    const index = parent.elements.indexOf(inline);
    editor.replace(parent.elements[index - 1].end, inline.end, '');
    if (parent.elements.length === 2) {
      editor.replace(parent.getStart(), parent.elements[0].getStart(), '');
      editor.replace(inline.end, parent.end, '');
    }
  }

  /** Gives each component that has none its `styles`. Says whether the file needs the import. */
  private static insertHooks(
    editor: SourceEditor,
    functions: Map<ts.Node, string>,
  ): boolean {
    const components = [...functions].flatMap(([node, name]) =>
      name === 'new' && ts.isFunctionDeclaration(node) && node.body
        ? [node.body]
        : [],
    );
    components.forEach(body => {
      const position = editor.getLineEnd(body.getStart());
      editor.replace(
        position,
        position,
        '  const styles = useThemeStyles();\n',
      );
    });
    return components.length > 0;
  }

  private reportOtherSheets(): void {
    const known = new Set(
      LOCAL_SHEETS.map(({file, sheet}) => `${file} ${sheet}`),
    );
    const program = createStyleProgram(ROOT, {patterns: ['src/**/*.{ts,tsx}']});
    const usage = new StyleUsage(program);
    program.files.forEach(sourceFile => {
      const file = usage.getPath(sourceFile);
      if (file.startsWith('src/styles/')) {
        return;
      }
      const {text} = this.editors.get(file) ?? sourceFile;
      const matches = text.matchAll(/(\w+) = StyleSheet\.create\(/g);
      [...matches].forEach(([, name]) => {
        if (!known.has(`${file} ${name}`)) {
          this.problems.push(`${file}: ${name} isn't in the table`);
        }
      });
    });
  }

  private static findSheet(editor: SourceEditor, name: string) {
    for (const statement of editor.sourceFile.statements) {
      const declaration = ts.isVariableStatement(statement)
        ? statement.declarationList.declarations.at(0)
        : undefined;
      const call = declaration?.initializer;
      if (
        declaration?.name.getText() === name &&
        call &&
        ts.isCallExpression(call) &&
        call.expression.getText() === 'StyleSheet.create' &&
        ts.isObjectLiteralExpression(call.arguments[0])
      ) {
        return {statement, literal: call.arguments[0]};
      }
    }
    return null;
  }

  /** What the component around a style calls the result of `useThemeStyles`, or gets it as. `new` when it has none yet. */
  private static getStylesName(
    node: ts.Node,
    functions: Map<ts.Node, string>,
  ): string | null {
    let component: ts.Node | undefined;
    for (
      let current: ts.Node | undefined = node;
      current;
      current = current.parent
    ) {
      if (
        ts.isFunctionDeclaration(current) ||
        ts.isArrowFunction(current) ||
        ts.isFunctionExpression(current)
      ) {
        component = current;
      }
    }
    if (!component || !isFunctionNode(component)) {
      return null;
    }
    let name = functions.get(component);
    if (!name) {
      const {body} = component;
      const hook = (body && ts.isBlock(body) ? [...body.statements] : [])
        .filter(ts.isVariableStatement)
        .flatMap(({declarationList}) => [...declarationList.declarations])
        .find(({initializer}) => initializer?.getText() === 'useThemeStyles()');
      const props = component.parameters.at(0)?.name;
      const isProp =
        !!props &&
        ts.isObjectBindingPattern(props) &&
        props.elements.some(item => item.name.getText() === 'styles');
      name = hook?.name.getText() ?? (isProp ? 'styles' : 'new');
      if (name === 'new' && !ts.isFunctionDeclaration(component)) {
        return null;
      }
      functions.set(component, name);
    }
    return name === 'new' ? 'styles' : name;
  }

  /** The style as it goes into `staticStyles`: with its new name, its colours and its comment. */
  private static getStyleText(
    {comment, code}: StyleBlock,
    {replace = {}, styles}: LocalSheet,
    name: string,
  ): string {
    const style = styles[name];
    let text = code;
    Object.entries(replace).forEach(([from, to]) => {
      text = /^\w+$/.test(from)
        ? text.replace(new RegExp(`\\b${from}\\b`, 'g'), to)
        : text.split(from).join(to);
    });
    text = text.replace(/^\w+/, style.to ?? name);
    const colors = Object.entries(style.colors ?? {})
      .map(([property, key]) => `    ${property}: theme.${key},\n`)
      .join('');
    text = text.replace(/(,?)\s*\},?$/, `,\n${colors}  },`);
    const lines =
      style.comment ?? (style.commentRule ? [] : getCommentLines(comment));
    return `${lines.map(line => `    // ${line}\n`).join('')}${`  ${text}`
      .split('\n')
      .map(line => (line ? `  ${line}` : line))
      .join('\n')}\n`;
  }

  /** Removes a statement with the comment right above it and the blank line after it. */
  private static removeStatement(
    editor: SourceEditor,
    statement: ts.Statement,
  ): void {
    const start = editor.getLineStart(statement.getStart());
    const above = editor.text.slice(statement.getFullStart(), start);
    const comment = (above.split(/\n[ \t]*(?=\n)/).at(-1) ?? '').replace(
      /^\n/,
      '',
    );
    const end = editor.getLineEnd(statement.end);
    const isAlone =
      editor.text.slice(0, start - comment.length).endsWith('\n\n') &&
      editor.text.charAt(end) === '\n';
    editor.replace(start - comment.length, isAlone ? end + 1 : end, '');
  }
}

function run() {
  const cli = new CLI({
    positionalArgs: [
      {
        name: 'step',
        description: `One of ${STEPS.join(', ')}`,
        parse: value => {
          const step = STEPS.find(name => name === value);
          if (!step) {
            throw new Error(`The step is one of ${STEPS.join(', ')}.`);
          }
          return step;
        },
      },
    ],
  });
  if (!new StyleMigration().run(cli.positionalArgs.step)) {
    process.exit(1);
  }
}

if (require.main === module) {
  run();
}

export default StyleMigration;
