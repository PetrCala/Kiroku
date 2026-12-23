/* eslint-disable no-bitwise -- the TypeScript API keeps its flags in bit masks */
/**
 * Goes from a `style` prop back to the object literals that end up in it, through lists, conditions, constants, `useMemo` and functions.
 */
import ts from 'typescript';
import {
  getCallName,
  getReturnedExpressions,
  isFunctionNode,
} from './StyleExpressions';
import {
  STYLES_DIR,
  getDefaultExport,
  getModuleName,
  getPropertyName,
  unwrap,
} from '../../utils/StyleUsage';
import type StyleUsage from '../../utils/StyleUsage';
import type {StyleProgram} from '../../utils/StyleUsage';

const STYLE_PROP = /^style$|[a-z]Styles?$/;

/** How an object literal gets into a style prop. */
type StyleRoute =
  | 'direct'
  | 'local constant'
  | 'module constant'
  | 'useMemo'
  | 'function'
  | 'typed as a style';

type FoundValue = {value: ts.Node; route: StyleRoute};

type InlineStyle = {
  node: ts.ObjectLiteralExpression;
  /** The props it reaches, as `View.style`. */
  props: Set<string>;
  route: StyleRoute;
};

class StyleTracer {
  /** Results of `useAnimatedStyle` that reach a style prop. */
  public readonly animatedStyles = new Set<ts.CallExpression>();

  private readonly checker: ts.TypeChecker;

  private readonly usage: StyleUsage;

  private readonly files: ts.SourceFile[];

  private readonly found = new Map<ts.ObjectLiteralExpression, InlineStyle>();

  constructor(program: StyleProgram, usage: StyleUsage) {
    this.checker = program.checker;
    this.files = program.files;
    this.usage = usage;
  }

  /** Every object literal outside `src/styles` that is a style. */
  public getInlineStyles(files: ts.SourceFile[]): InlineStyle[] {
    files.forEach(file => this.traceProps(file));
    // What the way back from the props doesn't reach: styles that are built in one file and handed to another.
    files.forEach(file => this.findTypedStyles(file));
    return [...this.found.values()]
      .filter(({node}) => node.properties.length > 0)
      .sort(
        (a, b) =>
          this.usage
            .getPath(a.node.getSourceFile())
            .localeCompare(this.usage.getPath(b.node.getSourceFile())) ||
          a.node.pos - b.node.pos,
      );
  }

  private traceProps(sourceFile: ts.SourceFile) {
    const visit = (node: ts.Node) => {
      if (
        ts.isJsxAttribute(node) &&
        ts.isIdentifier(node.name) &&
        STYLE_PROP.test(node.name.text) &&
        node.initializer &&
        ts.isJsxExpression(node.initializer) &&
        node.initializer.expression
      ) {
        const component = node.parent.parent.tagName.getText();
        this.trace(
          node.initializer.expression,
          `${component}.${node.name.text}`,
          'direct',
        );
      } else if (ts.isPropertyAssignment(node)) {
        // Options of a navigator, or props that are put together in an object.
        const name = getPropertyName(node);
        if (name !== undefined && STYLE_PROP.test(name)) {
          this.trace(node.initializer, `{${name}}`, 'direct');
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }

  private trace(
    expression: ts.Expression,
    prop: string,
    route: StyleRoute,
    seen = new Set<ts.Node>(),
  ) {
    const node = unwrap(expression);
    if (seen.has(node)) {
      return;
    }
    seen.add(node);
    const follow = (next: ts.Expression, nextRoute = route) =>
      this.trace(next, prop, nextRoute, seen);

    if (ts.isObjectLiteralExpression(node)) {
      this.add(node, prop, route);
      // `{...(isOpen && {opacity: 1})}`: the inner object is part of the outer one, which already counts.
    } else if (ts.isArrayLiteralExpression(node)) {
      node.elements.forEach(element =>
        follow(ts.isSpreadElement(element) ? element.expression : element),
      );
    } else if (ts.isConditionalExpression(node)) {
      follow(node.whenTrue);
      follow(node.whenFalse);
    } else if (ts.isBinaryExpression(node)) {
      if (node.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) {
        follow(node.left);
      }
      follow(node.right);
    } else if (isFunctionNode(node)) {
      getReturnedExpressions(node).forEach(returned => follow(returned));
    } else if (ts.isIdentifier(node)) {
      this.traceName(node, follow);
    } else if (
      ts.isPropertyAccessExpression(node) ||
      ts.isElementAccessExpression(node)
    ) {
      this.traceMember(node, follow);
    } else if (ts.isCallExpression(node)) {
      this.traceCall(node, follow);
    }
  }

  /** The values of a name that is a variable or a function of the app outside `src/styles`: one, or one for each platform file. */
  private findValues(node: ts.Identifier): FoundValue[] {
    let symbol = this.checker.getSymbolAtLocation(node);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) {
      symbol = this.checker.getAliasedSymbol(symbol);
    }
    const declaration = symbol?.valueDeclaration;
    const file = declaration?.getSourceFile();
    if (!declaration || !file || this.isStyleFile(file)) {
      return [];
    }
    if (ts.isFunctionDeclaration(declaration)) {
      return [
        {value: declaration, route: 'function'},
        ...this.findOnOtherPlatforms(file, declaration, 'function'),
      ];
    }
    if (!ts.isVariableDeclaration(declaration) || !declaration.initializer) {
      return [];
    }
    const value = unwrap(declaration.initializer);
    const isModuleLevel = ts.isSourceFile(declaration.parent.parent.parent);
    return isModuleLevel
      ? [
          {value, route: 'module constant'},
          ...this.findOnOtherPlatforms(file, value, 'module constant'),
        ]
      : [{value, route: 'local constant'}];
  }

  /** The checker only sees the plain file of `index.ts` and `index.ios.ts`. What the others export as default takes its place there. */
  private findOnOtherPlatforms(
    file: ts.SourceFile,
    value: ts.Node,
    route: StyleRoute,
  ): FoundValue[] {
    if (getDefaultExport(file) !== value) {
      return [];
    }
    const name = getModuleName(this.usage.getPath(file), '');
    return this.files
      .filter(
        other =>
          other !== file &&
          getModuleName(this.usage.getPath(other), '') === name,
      )
      .flatMap(other => {
        const otherValue = getDefaultExport(other);
        return otherValue ? [{value: otherValue, route}] : [];
      });
  }

  private isStyleFile(file: ts.SourceFile): boolean {
    return this.usage.getPath(file).startsWith(STYLES_DIR);
  }

  private traceName(
    node: ts.Identifier,
    follow: (next: ts.Expression, route?: StyleRoute) => void,
  ) {
    this.findValues(node).forEach(({value, route}) => {
      if (ts.isFunctionDeclaration(value)) {
        getReturnedExpressions(value).forEach(returned =>
          follow(returned, 'function'),
        );
      } else {
        follow(value as ts.Expression, route);
      }
    });
  }

  /** `localStyles.row` and `SIZE_STYLES[size]`, for a plain object. The keys of a `StyleSheet.create` are listed on their own. */
  private traceMember(
    node: ts.PropertyAccessExpression | ts.ElementAccessExpression,
    follow: (next: ts.Expression, route?: StyleRoute) => void,
  ) {
    const owner = unwrap(node.expression);
    if (ts.isIdentifier(owner)) {
      this.findValues(owner).forEach(found =>
        this.traceProperties(node, found, follow),
      );
    }
  }

  private traceProperties(
    node: ts.PropertyAccessExpression | ts.ElementAccessExpression,
    found: FoundValue,
    follow: (next: ts.Expression, route?: StyleRoute) => void,
  ) {
    let object = found.value;
    if (
      ts.isCallExpression(object) &&
      getCallName(object) === 'useMemo' &&
      isFunctionNode(object.arguments.at(0))
    ) {
      const [returned] = getReturnedExpressions(
        object.arguments[0] as ts.ArrowFunction,
      );
      object = returned ? unwrap(returned) : object;
    }
    if (!ts.isObjectLiteralExpression(object)) {
      return;
    }
    object.properties.forEach(property => {
      if (
        ts.isPropertyAssignment(property) &&
        (ts.isElementAccessExpression(node) ||
          getPropertyName(property) === node.name.text)
      ) {
        follow(property.initializer, found.route);
      }
    });
  }

  private traceCall(
    node: ts.CallExpression,
    follow: (next: ts.Expression, route?: StyleRoute) => void,
  ) {
    const name = getCallName(node);
    if (name === 'useAnimatedStyle') {
      this.animatedStyles.add(node);
      return;
    }
    const [first] = node.arguments;
    if (name === 'useMemo' && isFunctionNode(first)) {
      getReturnedExpressions(first).forEach(returned =>
        follow(returned, 'useMemo'),
      );
      return;
    }
    if (
      /(^StyleSheet\.(flatten|compose)|\.(combineStyles|parseStyleAsArray|parseStyleFromFunction))$/.test(
        name,
      )
    ) {
      node.arguments.forEach(argument => follow(argument));
      return;
    }
    if (
      ts.isPropertyAccessExpression(node.expression) &&
      /^(filter|concat|flat)$/.test(node.expression.name.text)
    ) {
      follow(node.expression.expression);
      return;
    }
    if (ts.isIdentifier(node.expression)) {
      this.findValues(node.expression).forEach(({value}) => {
        if (isFunctionNode(value)) {
          getReturnedExpressions(value).forEach(returned =>
            follow(returned, 'function'),
          );
        }
      });
    }
  }

  private findTypedStyles(sourceFile: ts.SourceFile) {
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node)) {
        const name = getCallName(node);
        if (name === 'StyleSheet.create' || name === 'useAnimatedStyle') {
          return;
        }
      }
      if (ts.isObjectLiteralExpression(node)) {
        if (this.found.has(node)) {
          return;
        }
        const type = this.checker.getContextualType(node);
        if (type && this.isStyleType(type)) {
          this.add(node, 'a value of a style type', 'typed as a style');
          return;
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }

  private isStyleType(type: ts.Type): boolean {
    const parts = type.isUnionOrIntersection() ? type.types : [type];
    return parts.some(part =>
      part === type
        ? !!(part.flags & ts.TypeFlags.Object) &&
          ['marginTop', 'opacity', 'backgroundColor'].every(
            name => !!this.checker.getPropertyOfType(part, name),
          )
        : this.isStyleType(part),
    );
  }

  private add(
    node: ts.ObjectLiteralExpression,
    prop: string,
    route: StyleRoute,
  ) {
    if (this.isStyleFile(node.getSourceFile())) {
      return;
    }
    const known = this.found.get(node);
    if (known) {
      known.props.add(prop);
      return;
    }
    this.found.set(node, {node, props: new Set([prop]), route});
  }
}

export default StyleTracer;
export type {InlineStyle, StyleRoute};
