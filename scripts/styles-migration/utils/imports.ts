/** Adds and removes imports, and takes out what a change left without a use. */
import ts from 'typescript';
import type SourceEditor from './SourceEditor';

/** The order in which the app's files list their imports, roughly. */
const IMPORT_GROUPS = [
  '@components/',
  '@context/',
  '@hooks/',
  '@libs/',
  '@navigation/',
  '@screens/',
  '@styles/',
  '@userActions/',
  '@src/',
  '../',
  './',
];

function getImports(sourceFile: ts.SourceFile): ts.ImportDeclaration[] {
  return sourceFile.statements.filter(ts.isImportDeclaration);
}

function getModule(declaration: ts.ImportDeclaration): string {
  return ts.isStringLiteral(declaration.moduleSpecifier)
    ? declaration.moduleSpecifier.text
    : '';
}

function getRank(module: string): number {
  const group = IMPORT_GROUPS.findIndex(prefix => module.startsWith(prefix));
  return group < 0 ? 0 : group + 1;
}

/** How often a name is used, apart from the import that brings it in. */
function countUses(sourceFile: ts.SourceFile, name: string): number {
  let count = 0;
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node)) {
      return;
    }
    if (ts.isIdentifier(node) && node.text === name) {
      const {parent} = node;
      const isMemberName =
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent)) &&
          parent.name === node) ||
        (ts.isJsxAttribute(parent) && parent.name === node);
      if (!isMemberName) {
        count++;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return count;
}

/** Makes sure the file imports `name` (`useTheme`, `{StyleSheet}` or `colors, {shadows}`) from a module. */
function addImport(editor: SourceEditor, name: string, module: string): void {
  const [defaultName = '', namedPart = ''] = name.startsWith('{')
    ? ['', name]
    : name.split(/,\s*(?=\{)/);
  const named = namedPart
    .replace(/[{}\s]/g, '')
    .split(',')
    .filter(Boolean);
  const imports = getImports(editor.sourceFile);
  const existing = imports.find(
    item => getModule(item) === module && !item.importClause?.isTypeOnly,
  );
  if (existing?.importClause) {
    const {name: currentDefault, namedBindings} = existing.importClause;
    const current =
      namedBindings && ts.isNamedImports(namedBindings)
        ? namedBindings.elements.map(item => item.getText())
        : [];
    const missing = named.filter(item => !current.includes(item));
    if ((!defaultName || currentDefault) && missing.length === 0) {
      return;
    }
    const allNamed = [...current, ...missing].sort((a, b) =>
      a.localeCompare(b),
    );
    const parts = [
      currentDefault?.text ?? defaultName,
      allNamed.length > 0 ? `{${allNamed.join(', ')}}` : '',
    ].filter(Boolean);
    editor.replace(
      existing.getStart(),
      existing.end,
      `import ${parts.join(', ')} from '${module}';`,
    );
    editor.apply();
    return;
  }
  const text = `import ${name} from '${module}';\n`;
  const rank = getRank(module);
  const folder = module.slice(0, module.lastIndexOf('/') + 1);
  // Behind its neighbours from the same folder, whatever order the file has.
  const neighbours = imports.filter(item => getModule(item).startsWith(folder));
  const previous =
    neighbours.findLast(item => getModule(item) <= module) ??
    neighbours.at(-1) ??
    imports.findLast(item => getRank(getModule(item)) <= rank);
  const position = previous
    ? editor.getLineEnd(previous.end)
    : (imports.at(0)?.getStart() ?? 0);
  editor.replace(position, position, text);
  editor.apply();
}

function removeUnusedImports(editor: SourceEditor, names: string[]): void {
  const unused = new Set(
    names.filter(name => countUses(editor.sourceFile, name) === 0),
  );
  getImports(editor.sourceFile).forEach(declaration => {
    const clause = declaration.importClause;
    if (!clause) {
      return;
    }
    const isDefaultUnused = !!clause.name && unused.has(clause.name.text);
    const elements =
      clause.namedBindings && ts.isNamedImports(clause.namedBindings)
        ? [...clause.namedBindings.elements]
        : [];
    const kept = elements.filter(item => !unused.has(item.name.text));
    if (!isDefaultUnused && kept.length === elements.length) {
      return;
    }
    const parts = [
      clause.name && !isDefaultUnused ? clause.name.text : '',
      kept.length > 0 ? `{${kept.map(item => item.getText()).join(', ')}}` : '',
    ].filter(Boolean);
    if (parts.length === 0) {
      // A lint comment above the import goes with it.
      const start = editor.getLineStart(declaration.getStart());
      const above = /(?:^|\n)(\/\/ eslint-disable-next-line [^\n]*\n)$/.exec(
        editor.text.slice(0, start),
      );
      editor.replace(
        start - (above?.[1].length ?? 0),
        editor.getLineEnd(declaration.end),
        '',
      );
      return;
    }
    editor.replace(
      declaration.getStart(),
      declaration.end,
      `import ${clause.isTypeOnly ? 'type ' : ''}${parts.join(', ')} from ${declaration.moduleSpecifier.getText()};`,
    );
  });
  editor.apply();
}

/** Takes out `const theme = useTheme()`, or the names of `const {text, border} = useTheme()`, that nothing reads any more. */
function removeUnusedHooks(editor: SourceEditor, hooks: string[]): void {
  const visit = (node: ts.Node) => {
    const declaration = ts.isVariableStatement(node)
      ? node.declarationList.declarations.at(0)
      : undefined;
    const call = declaration?.initializer;
    if (
      !declaration ||
      !call ||
      !ts.isCallExpression(call) ||
      !hooks.includes(call.expression.getText())
    ) {
      ts.forEachChild(node, visit);
      return;
    }
    const scope = node.parent;
    const isUsed = (name: string) => {
      let count = 0;
      const search = (inner: ts.Node) => {
        const {parent} = inner;
        if (
          ts.isIdentifier(inner) &&
          inner.text === name &&
          !(ts.isPropertyAccessExpression(parent) && parent.name === inner) &&
          !(ts.isPropertyAssignment(parent) && parent.name === inner)
        ) {
          count++;
        }
        ts.forEachChild(inner, search);
      };
      search(scope);
      return count > 1;
    };
    const remove = () =>
      editor.replace(
        editor.getLineStart(node.getStart()),
        editor.getLineEnd(node.end),
        '',
      );
    if (ts.isIdentifier(declaration.name)) {
      if (!isUsed(declaration.name.text)) {
        remove();
      }
      return;
    }
    if (ts.isObjectBindingPattern(declaration.name)) {
      const {elements} = declaration.name;
      const kept = elements.filter(item => isUsed(item.name.getText()));
      if (kept.length === 0) {
        remove();
      } else if (kept.length < elements.length) {
        editor.replace(
          declaration.name.getStart(),
          declaration.name.end,
          `{${kept.map(item => item.getText()).join(', ')}}`,
        );
      }
    }
  };
  visit(editor.sourceFile);
  editor.apply();
}

export {addImport, countUses, removeUnusedHooks, removeUnusedImports};
