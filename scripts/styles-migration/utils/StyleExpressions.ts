/* eslint-disable no-bitwise -- the TypeScript API keeps its flags in bit masks */
/* eslint-disable max-classes-per-file -- the error type belongs to the evaluator */
/**
 * Works out what a style written in a component is worth, without running the component: `theme.border`, `variables.iconSizeSmall / 2`,
 * `styles.mb2` and `StyleUtils.getBorderColorStyle(theme.border)` all have a value for one theme on one platform. Whatever depends on props,
 * state or the screen doesn't, and is dynamic.
 */
import path from 'path';
import ts from 'typescript';
import {getModuleName, unwrap} from '../../utils/StyleUsage';
import type StyleUsage from '../../utils/StyleUsage';
import type {StyleProgram} from '../../utils/StyleUsage';
import type {StyleCase, StyleObject} from './StyleValues';

/** Modules outside `src/styles` that are safe to load for their values. */
const LOADABLE_MODULE =
  /^src\/(styles\/|CONST\.ts$|SCREENS\.ts$|libs\/Browser\/)/;

const KEYWORD_VALUES = new Map<ts.SyntaxKind, unknown>([
  [ts.SyntaxKind.TrueKeyword, true],
  [ts.SyntaxKind.FalseKeyword, false],
  [ts.SyntaxKind.NullKeyword, null],
]);

/** The right side is only computed when the left one asks for it, as in the running code. */
const OPERATORS = new Map<
  ts.SyntaxKind,
  (left: unknown, getRight: () => unknown) => unknown
>([
  [
    ts.SyntaxKind.AmpersandAmpersandToken,
    (left, getRight) => (left ? getRight() : left),
  ],
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- this is what `||` in the source does
  [ts.SyntaxKind.BarBarToken, (left, getRight) => left || getRight()],
  [ts.SyntaxKind.QuestionQuestionToken, (left, getRight) => left ?? getRight()],
  [
    ts.SyntaxKind.PlusToken,
    (left, getRight) => (left as number) + (getRight() as number),
  ],
  [
    ts.SyntaxKind.MinusToken,
    (left, getRight) => (left as number) - (getRight() as number),
  ],
  [
    ts.SyntaxKind.AsteriskToken,
    (left, getRight) => (left as number) * (getRight() as number),
  ],
  [
    ts.SyntaxKind.SlashToken,
    (left, getRight) => (left as number) / (getRight() as number),
  ],
  [
    ts.SyntaxKind.LessThanToken,
    (left, getRight) => (left as number) < (getRight() as number),
  ],
  [
    ts.SyntaxKind.LessThanEqualsToken,
    (left, getRight) => (left as number) <= (getRight() as number),
  ],
  [
    ts.SyntaxKind.GreaterThanToken,
    (left, getRight) => (left as number) > (getRight() as number),
  ],
  [
    ts.SyntaxKind.GreaterThanEqualsToken,
    (left, getRight) => (left as number) >= (getRight() as number),
  ],
  [
    ts.SyntaxKind.EqualsEqualsEqualsToken,
    (left, getRight) => left === getRight(),
  ],
  [
    ts.SyntaxKind.ExclamationEqualsEqualsToken,
    (left, getRight) => left !== getRight(),
  ],
]);

/** Thrown when a value is only known while the app runs. The message names what it depends on. */
class DynamicValueError extends Error {}

type EvaluationResult =
  {isStatic: true; values: unknown[]} | {isStatic: false; reason: string};

/** The source of a node on one line, without its comments. */
function shorten(node: ts.Node, length = 80): string {
  const text = node
    .getText()
    .replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, '')
    .replace(/\s+/g, ' ');
  return text.length > length ? `${text.slice(0, length)}...` : text;
}

function isFunctionNode(
  node: ts.Node | undefined,
): node is ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration {
  return (
    !!node &&
    (ts.isArrowFunction(node) ||
      ts.isFunctionExpression(node) ||
      ts.isFunctionDeclaration(node))
  );
}

/** Every expression a function can return, without looking into functions inside it. */
function getReturnedExpressions(
  node: ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration,
): ts.Expression[] {
  if (!node.body) {
    return [];
  }
  if (!ts.isBlock(node.body)) {
    return [node.body];
  }
  const expressions: ts.Expression[] = [];
  const visit = (child: ts.Node) => {
    if (ts.isReturnStatement(child) && child.expression) {
      expressions.push(child.expression);
    }
    if (!isFunctionNode(child)) {
      ts.forEachChild(child, visit);
    }
  };
  ts.forEachChild(node.body, visit);
  return expressions;
}

/** The name a call goes by: `useMemo` for `React.useMemo(...)`, `StyleSheet.create` for itself. */
function getCallName(node: ts.CallExpression): string {
  return node.expression.getText().replace(/^React\./, '');
}

class StyleEvaluator {
  private readonly checker: ts.TypeChecker;

  private readonly rootDir: string;

  private readonly usage: StyleUsage;

  private readonly cases: StyleCase[];

  /** Constants being computed right now, to stop at one that refers to itself. */
  private readonly active = new Set<ts.Node>();

  constructor(program: StyleProgram, usage: StyleUsage, cases: StyleCase[]) {
    this.checker = program.checker;
    this.rootDir = program.rootDir;
    this.usage = usage;
    this.cases = cases;
  }

  /** The value of an expression in every case, or why it has none. */
  public evaluate(node: ts.Expression): EvaluationResult {
    try {
      return {
        isStatic: true,
        values: this.cases.map(styleCase => this.compute(node, styleCase)),
      };
    } catch (error) {
      this.active.clear();
      if (error instanceof DynamicValueError) {
        return {isStatic: false, reason: error.message};
      }
      return {isStatic: false, reason: `failed on ${shorten(node, 40)}`};
    }
  }

  private compute(expression: ts.Expression, styleCase: StyleCase): unknown {
    const node = unwrap(expression);
    if (ts.isNumericLiteral(node)) {
      return Number(node.text);
    }
    if (ts.isStringLiteralLike(node)) {
      return node.text;
    }
    if (ts.isObjectLiteralExpression(node)) {
      return this.computeObject(node, styleCase);
    }
    if (ts.isArrayLiteralExpression(node)) {
      return node.elements.flatMap(element =>
        ts.isSpreadElement(element)
          ? (this.compute(element.expression, styleCase) as unknown[])
          : [this.compute(element, styleCase)],
      );
    }
    if (ts.isIdentifier(node)) {
      return this.computeIdentifier(node, styleCase);
    }
    if (ts.isPropertyAccessExpression(node)) {
      return this.computeMember(node, node.name.text, styleCase);
    }
    if (ts.isElementAccessExpression(node)) {
      const key = this.compute(node.argumentExpression, styleCase);
      return this.computeMember(node, String(key), styleCase);
    }
    if (ts.isTemplateExpression(node)) {
      return node.templateSpans.reduce(
        (text, span) =>
          `${text}${String(this.compute(span.expression, styleCase))}${span.literal.text}`,
        node.head.text,
      );
    }
    if (ts.isConditionalExpression(node)) {
      return this.compute(node.condition, styleCase)
        ? this.compute(node.whenTrue, styleCase)
        : this.compute(node.whenFalse, styleCase);
    }
    if (ts.isPrefixUnaryExpression(node)) {
      const value = this.compute(node.operand, styleCase);
      if (node.operator === ts.SyntaxKind.MinusToken) {
        return -(value as number);
      }
      if (node.operator === ts.SyntaxKind.ExclamationToken) {
        return !value;
      }
      throw new DynamicValueError(shorten(node));
    }
    if (ts.isBinaryExpression(node)) {
      return this.computeBinary(node, styleCase);
    }
    if (ts.isCallExpression(node)) {
      return this.computeCall(node, styleCase);
    }
    if (KEYWORD_VALUES.has(node.kind)) {
      return KEYWORD_VALUES.get(node.kind);
    }
    throw new DynamicValueError(shorten(node));
  }

  private computeObject(
    node: ts.ObjectLiteralExpression,
    styleCase: StyleCase,
  ): StyleObject {
    const result: StyleObject = {};
    node.properties.forEach(property => {
      if (ts.isSpreadAssignment(property)) {
        Object.assign(result, this.compute(property.expression, styleCase));
      } else if (ts.isShorthandPropertyAssignment(property)) {
        result[property.name.text] = this.computeIdentifier(
          property.name,
          styleCase,
        );
      } else if (ts.isPropertyAssignment(property)) {
        const name = ts.isComputedPropertyName(property.name)
          ? String(this.compute(property.name.expression, styleCase))
          : property.name.text;
        result[name] = this.compute(property.initializer, styleCase);
      } else {
        throw new DynamicValueError(shorten(property));
      }
    });
    return result;
  }

  private computeIdentifier(
    node: ts.Identifier,
    styleCase: StyleCase,
  ): unknown {
    if (node.text === 'undefined') {
      return undefined;
    }
    if (node.text === 'Math') {
      return Math;
    }
    const symbol = ts.isShorthandPropertyAssignment(node.parent)
      ? this.checker.getShorthandAssignmentValueSymbol(node.parent)
      : this.checker.getSymbolAtLocation(node);
    const declaration = symbol?.declarations?.at(0);
    if (!symbol || !declaration) {
      throw new DynamicValueError(node.text);
    }

    const imported = this.findImport(declaration);
    if (imported) {
      const importer = declaration.getSourceFile().fileName;
      if (this.isLoadable(imported.specifier, importer, styleCase)) {
        const module = styleCase.loader.loadImport(
          imported.specifier,
          importer,
        ) as StyleObject;
        return imported.name === '*' ? module : module[imported.name];
      }
      const target = this.followImport(symbol, declaration, styleCase);
      return this.computeDeclaration(target, node, styleCase);
    }

    const styleObject = this.findStyleObject(node, declaration, styleCase);
    return styleObject ?? this.computeDeclaration(declaration, node, styleCase);
  }

  /** A hook result or a parameter that is the theme, the styles or `StyleUtils`. */
  private findStyleObject(
    node: ts.Expression,
    declaration: ts.Node | undefined,
    styleCase: StyleCase,
  ): StyleObject | undefined {
    const initializer =
      declaration && ts.isVariableDeclaration(declaration)
        ? declaration.initializer && unwrap(declaration.initializer)
        : undefined;
    const comesFromHook = !!initializer && ts.isCallExpression(initializer);
    if (
      declaration &&
      !ts.isParameter(declaration) &&
      !ts.isBindingElement(declaration) &&
      !comesFromHook
    ) {
      return undefined;
    }
    const name = this.usage.getStyleObjectName(
      this.checker.getTypeAtLocation(node),
    );
    if (name === 'theme') {
      return styleCase.theme;
    }
    if (name === 'index') {
      return styleCase.styles;
    }
    return name === 'StyleUtils' ? styleCase.styleUtils : undefined;
  }

  private computeDeclaration(
    declaration: ts.Node | undefined,
    node: ts.Identifier,
    styleCase: StyleCase,
  ): unknown {
    if (
      !declaration ||
      !ts.isVariableDeclaration(declaration) ||
      !declaration.initializer ||
      !(ts.getCombinedNodeFlags(declaration) & ts.NodeFlags.Const)
    ) {
      if (declaration && ts.isBindingElement(declaration)) {
        return this.computeBinding(declaration, node, styleCase);
      }
      throw new DynamicValueError(node.text);
    }
    if (this.active.has(declaration)) {
      throw new DynamicValueError(node.text);
    }
    this.active.add(declaration);
    const value = this.compute(declaration.initializer, styleCase);
    this.active.delete(declaration);
    return value;
  }

  /** `const {width} = SIZES`, for a source that has a value itself. */
  private computeBinding(
    element: ts.BindingElement,
    node: ts.Identifier,
    styleCase: StyleCase,
  ): unknown {
    const pattern = element.parent;
    const declaration = pattern.parent;
    const name = element.propertyName ?? element.name;
    if (
      element.dotDotDotToken ||
      !ts.isObjectBindingPattern(pattern) ||
      !ts.isVariableDeclaration(declaration) ||
      !declaration.initializer ||
      !ts.isIdentifier(name)
    ) {
      throw new DynamicValueError(node.text);
    }
    const source = this.compute(declaration.initializer, styleCase);
    return (source as StyleObject)[name.text];
  }

  private findImport(
    declaration: ts.Declaration,
  ): {specifier: string; name: string} | undefined {
    let importDeclaration: ts.Node | undefined;
    let name = 'default';
    if (ts.isImportClause(declaration)) {
      importDeclaration = declaration.parent;
    } else if (ts.isImportSpecifier(declaration)) {
      importDeclaration = declaration.parent.parent.parent;
      name = (declaration.propertyName ?? declaration.name).text;
    } else if (ts.isNamespaceImport(declaration)) {
      importDeclaration = declaration.parent.parent;
      name = '*';
    }
    return importDeclaration &&
      ts.isImportDeclaration(importDeclaration) &&
      ts.isStringLiteral(importDeclaration.moduleSpecifier)
      ? {specifier: importDeclaration.moduleSpecifier.text, name}
      : undefined;
  }

  private isLoadable(
    specifier: string,
    importer: string,
    styleCase: StyleCase,
  ): boolean {
    if (specifier === 'react-native') {
      return true;
    }
    try {
      const file = styleCase.loader.resolve(specifier, importer);
      return (
        !!file &&
        LOADABLE_MODULE.test(
          path.relative(this.rootDir, file).split(path.sep).join('/'),
        )
      );
    } catch {
      return false;
    }
  }

  /** What an imported name stands for. Not followed to a file that another platform has a version of, as the checker only sees the plain one. */
  private followImport(
    symbol: ts.Symbol,
    declaration: ts.Declaration,
    styleCase: StyleCase,
  ): ts.Declaration | undefined {
    const target =
      symbol.flags & ts.SymbolFlags.Alias
        ? this.checker.getAliasedSymbol(symbol).valueDeclaration
        : symbol.valueDeclaration;
    const imported = this.findImport(declaration);
    if (!target || !imported) {
      return target;
    }
    const importer = declaration.getSourceFile().fileName;
    const file = target.getSourceFile().fileName;
    let resolved: string | undefined;
    try {
      resolved = styleCase.loader.resolve(imported.specifier, importer);
    } catch {
      return target;
    }
    if (
      resolved &&
      getModuleName(resolved, '') === getModuleName(file, '') &&
      path.resolve(resolved) !== path.resolve(file)
    ) {
      throw new DynamicValueError(`${symbol.name}, by platform`);
    }
    return target;
  }

  private computeMember(
    node: ts.PropertyAccessExpression | ts.ElementAccessExpression,
    name: string,
    styleCase: StyleCase,
  ): unknown {
    const object = this.compute(node.expression, styleCase);
    if (object === undefined || object === null) {
      if (node.questionDotToken) {
        return undefined;
      }
      throw new DynamicValueError(shorten(node));
    }
    if (typeof object === 'object' && !(name in object)) {
      throw new DynamicValueError(shorten(node));
    }
    return (object as StyleObject)[name];
  }

  private computeBinary(
    node: ts.BinaryExpression,
    styleCase: StyleCase,
  ): unknown {
    const operator = OPERATORS.get(node.operatorToken.kind);
    if (!operator) {
      throw new DynamicValueError(shorten(node));
    }
    return operator(this.compute(node.left, styleCase), () =>
      this.compute(node.right, styleCase),
    );
  }

  private computeCall(node: ts.CallExpression, styleCase: StyleCase): unknown {
    const styleObject = this.findStyleObject(node, undefined, styleCase);
    if (styleObject) {
      return styleObject;
    }
    const callback = node.arguments.at(0);
    if (
      getCallName(node) === 'useMemo' &&
      callback &&
      isFunctionNode(callback)
    ) {
      const [returned, ...others] = getReturnedExpressions(callback);
      if (returned && others.length === 0) {
        return this.compute(returned, styleCase);
      }
    }
    if (ts.isIdentifier(node.expression)) {
      return this.computeOwnFunction(node, node.expression, styleCase);
    }
    if (!ts.isPropertyAccessExpression(node.expression)) {
      throw new DynamicValueError(`${getCallName(node)}()`);
    }
    const owner = this.compute(node.expression.expression, styleCase);
    const method = (owner as StyleObject | undefined)?.[
      node.expression.name.text
    ];
    if (typeof method !== 'function') {
      throw new DynamicValueError(`${getCallName(node)}()`);
    }
    const values = node.arguments.map(argument =>
      this.compute(argument, styleCase),
    );
    return (method as (...args: unknown[]) => unknown).apply(owner, values);
  }

  /** A function of the app without parameters and with one result, such as `useChartTheme()`, which only reads the theme. */
  private computeOwnFunction(
    node: ts.CallExpression,
    name: ts.Identifier,
    styleCase: StyleCase,
  ): unknown {
    const symbol = this.checker.getSymbolAtLocation(name);
    const local = symbol?.declarations?.at(0);
    const declaration =
      symbol && local ? this.followImport(symbol, local, styleCase) : undefined;
    if (
      !declaration ||
      !isFunctionNode(declaration) ||
      declaration.parameters.length > 0 ||
      this.active.has(declaration)
    ) {
      throw new DynamicValueError(`${name.text}()`);
    }
    const [returned, ...others] = getReturnedExpressions(declaration);
    if (!returned || others.length > 0) {
      throw new DynamicValueError(`${name.text}()`);
    }
    this.active.add(declaration);
    try {
      return this.compute(returned, styleCase);
    } catch (error) {
      throw error instanceof DynamicValueError
        ? new DynamicValueError(`${name.text}()`)
        : error;
    } finally {
      this.active.delete(declaration);
    }
  }
}

export default StyleEvaluator;
export {getCallName, getReturnedExpressions, isFunctionNode, shorten};
export type {EvaluationResult};
