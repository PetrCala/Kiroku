/**
 * Finds the inline style objects that helper classes can replace. An object qualifies when it's written with literals, `theme`, `styles` and
 * `variables` only, and is worth the same as one to three helper classes in every case (`StyleValues.loadStyleCases`). Everything else comes
 * with the reason why a person has to look at it.
 */
import ts from 'typescript';
import {TEST_FILE, STYLES_DIR, unwrap} from '../../utils/StyleUsage';
import type StyleUsage from '../../utils/StyleUsage';
import type {StyleProgram} from '../../utils/StyleUsage';
import StyleCatalog from './StyleCatalog';
import StyleEvaluator, {shorten} from './StyleExpressions';
import StyleTracer from './StyleTracer';
import type {StyleCase, StyleObject} from './StyleValues';

type InlineStyle = {
  file: string;
  node: ts.ObjectLiteralExpression;
  /** The styles that replace it. */
  keys?: string[];
  /** Why there are none. */
  reason?: string;
  /** Whether lint reports it: written right inside a style prop. */
  isDirect: boolean;
};

/** Properties of one family can overrule each other on web, whatever the order of the styles. */
const FAMILIES = [
  /^padding/,
  /^margin/,
  /^(top|left|right|bottom|start|end|inset)/,
  /^border.*Radius$/,
  /^border.*Width$/,
  /^border.*Color$/,
  /^flex(Grow|Shrink|Basis)?$/,
  /gap$/i,
  /^overflow/,
];

function areRelated(first: string, second: string): boolean {
  return (
    first !== second &&
    FAMILIES.some(family => family.test(first) && family.test(second))
  );
}

class InlineStyles {
  private readonly checker: ts.TypeChecker;

  private readonly evaluator: StyleEvaluator;

  private readonly catalog: StyleCatalog;

  constructor(
    private readonly program: StyleProgram,
    private readonly usage: StyleUsage,
    private readonly cases: StyleCase[],
    /** Keys of `index.ts` that mean no more than their value, as a helper class does, with the theme colour they are made of. */
    private readonly generalKeys: Record<string, string | null>,
  ) {
    this.checker = program.checker;
    this.evaluator = new StyleEvaluator(program, usage, cases);
    this.catalog = new StyleCatalog(
      cases,
      usage.getEntities('style').map(({name}) => name),
      [
        ...usage.getEntities('helper').map(({name}) => name),
        ...Object.keys(generalKeys),
      ].map(name => ({name, module: ''})),
    );
  }

  public find(): InlineStyle[] {
    const files = this.program.files.filter(file => {
      const name = this.usage.getPath(file);
      return !TEST_FILE.test(name) && !name.startsWith(STYLES_DIR);
    });
    return new StyleTracer(this.program, this.usage)
      .getInlineStyles(files)
      .map(({node, props, route}) => ({
        file: this.usage.getPath(node.getSourceFile()),
        node,
        isDirect:
          route === 'direct' && [...props].some(prop => !prop.startsWith('{')),
        ...this.match(node),
      }));
  }

  private match(
    node: ts.ObjectLiteralExpression,
  ): Pick<InlineStyle, 'keys' | 'reason'> {
    const result = this.evaluator.evaluate(node);
    if (!result.isStatic) {
      return {reason: `depends on ${result.reason}`};
    }
    const constant = this.findOwnConstant(node);
    if (constant) {
      return {reason: `uses ${constant}`};
    }
    const {named, helpers} = this.catalog.findEquivalents(result.values);
    if (helpers.length === 0) {
      return {
        reason:
          named.length > 0
            ? `the same as ${named.join(', ')}`
            : 'no style has this value',
      };
    }
    const [keys] = helpers;
    const themeKey = this.findOtherThemeKey(node, keys);
    if (themeKey) {
      return {reason: `theme.${themeKey} only looks like ${keys.join(' + ')}`};
    }
    const neighbour = this.findRelatedNeighbour(node, keys);
    return neighbour
      ? {reason: `${neighbour} may overrule ${keys.join(' + ')} on web`}
      : {keys};
  }

  /** A name with a meaning of its own, such as `AVATAR_GAP`. A helper class with the same number doesn't say the same thing. */
  private findOwnConstant(node: ts.Node): string | undefined {
    if (ts.isIdentifier(node)) {
      const {parent} = node;
      const isName =
        (ts.isPropertyAssignment(parent) && parent.name === node) ||
        (ts.isPropertyAccessExpression(parent) && parent.name === node);
      if (isName || node.text === 'undefined') {
        return undefined;
      }
      const symbol = ts.isShorthandPropertyAssignment(parent)
        ? this.checker.getShorthandAssignmentValueSymbol(parent)
        : this.checker.getSymbolAtLocation(node);
      const declaration = symbol?.declarations?.at(0);
      const isStyleObject = !!this.usage.getStyleObjectName(
        this.checker.getTypeAtLocation(node),
      );
      const source =
        declaration && ts.isBindingElement(declaration)
          ? declaration.parent.parent
          : undefined;
      const isThemeKey =
        !!source &&
        ts.isVariableDeclaration(source) &&
        source.initializer?.getText() === 'useTheme()';
      const isVariables = node.text === 'variables';
      return isStyleObject || isThemeKey || isVariables ? undefined : node.text;
    }
    return ts.forEachChild(node, child => this.findOwnConstant(child));
  }

  /** A colour of the theme that isn't the one the style is made of: equal today, by accident. */
  private findOtherThemeKey(
    node: ts.ObjectLiteralExpression,
    keys: string[],
  ): string | undefined {
    const allowed = keys.map(key => this.generalKeys[key]);
    return node.properties
      .flatMap(property => /\btheme\.(\w+)/.exec(property.getText())?.[1] ?? [])
      .find(name => !allowed.includes(name));
  }

  /** Another style in the same list that sets a more or less specific version of one of the properties, or may do so. */
  private findRelatedNeighbour(
    node: ts.ObjectLiteralExpression,
    keys: string[],
  ): string | undefined {
    const properties = keys.flatMap(key =>
      Object.keys(this.cases[0].styles[key] as StyleObject),
    );
    let outer: ts.Node = node;
    while (
      ts.isArrayLiteralExpression(outer.parent) ||
      ts.isBinaryExpression(outer.parent) ||
      ts.isConditionalExpression(outer.parent) ||
      ts.isParenthesizedExpression(outer.parent)
    ) {
      outer = outer.parent;
    }
    const hasRelated = (names: string[]) =>
      names.some(name =>
        properties.some(property => areRelated(name, property)),
      );
    const neighbour = this.getStyles(outer as ts.Expression)
      .filter(style => style !== node)
      .find(style => {
        const result = this.evaluator.evaluate(style);
        if (result.isStatic) {
          return hasRelated(
            Object.keys((result.values[0] ?? {}) as StyleObject),
          );
        }
        return ts.isObjectLiteralExpression(style)
          ? hasRelated(
              style.properties.map(({name}) => name?.getText() ?? 'unknown'),
            )
          : properties.some(property =>
              FAMILIES.some(family => family.test(property)),
            );
      });
    return neighbour && shorten(neighbour);
  }

  /** The single styles in a list, without the conditions around them. */
  private getStyles(expression: ts.Expression): ts.Expression[] {
    const node = unwrap(expression);
    if (ts.isArrayLiteralExpression(node)) {
      return node.elements.flatMap(item => this.getStyles(item));
    }
    if (ts.isConditionalExpression(node)) {
      return [
        ...this.getStyles(node.whenTrue),
        ...this.getStyles(node.whenFalse),
      ];
    }
    return ts.isBinaryExpression(node) ? this.getStyles(node.right) : [node];
  }
}

export default InlineStyles;
