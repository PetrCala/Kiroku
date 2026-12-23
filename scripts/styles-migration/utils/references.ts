/** Replaces a style where a component uses it, by one or more others. */
import ts from 'typescript';
import type SourceEditor from './SourceEditor';

type Replacement = {
  node: ts.PropertyAccessExpression;
  /** What goes in its place, such as `styles.flexRow`. */
  references: string[];
  /** Comment lines to put above the place, without the slashes. */
  comment?: string[];
};

/** What needs a look by a person: a style that became a list where one object stood. */
type Outcome = {problem?: string; list?: string};

function skipWrappers(node: ts.Node): ts.Node {
  let current = node;
  while (
    ts.isParenthesizedExpression(current.parent) ||
    ts.isAsExpression(current.parent) ||
    ts.isNonNullExpression(current.parent)
  ) {
    current = current.parent;
  }
  return current;
}

function addComment(
  editor: SourceEditor,
  node: ts.Node,
  comment: string[],
): string | undefined {
  let current: ts.Node = node;
  while (current.parent && !ts.isJsxAttribute(current)) {
    current = current.parent;
  }
  if (!ts.isJsxAttribute(current)) {
    return 'there is no attribute to put the comment above';
  }
  const start = current.getStart();
  const line = editor.text.slice(editor.getLineStart(start), start);
  const indent = /^\s*$/.test(line) ? line : `${/^\s*/.exec(line)?.[0]}  `;
  const isAlone = line === indent;
  const lines = comment.map(text => `// ${text}\n${indent}`).join('');
  editor.replace(start, start, `${isAlone ? '' : `\n${indent}`}${lines}`);
  return undefined;
}

function replaceReference(
  editor: SourceEditor,
  {node, references, comment}: Replacement,
): Outcome {
  const place = `${editor.name}:${editor.getLine(node.getStart())}`;
  const outer = skipWrappers(node);
  const {parent} = outer;
  let list: string | undefined;
  if (references.length === 1) {
    editor.replace(node.getStart(), node.end, references[0]);
  } else if (ts.isSpreadAssignment(parent)) {
    editor.replace(
      parent.getStart(),
      parent.end,
      references.map(reference => `...${reference}`).join(', '),
    );
  } else if (ts.isArrayLiteralExpression(parent)) {
    editor.replace(node.getStart(), node.end, references.join(', '));
  } else if (
    ts.isJsxExpression(parent) ||
    (ts.isConditionalExpression(parent) && parent.condition !== outer) ||
    (ts.isBinaryExpression(parent) &&
      parent.right === outer &&
      parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken)
  ) {
    editor.replace(node.getStart(), node.end, `[${references.join(', ')}]`);
    list = `${place} ${node.getText()} is a list now`;
  } else {
    return {
      problem: `${place} ${node.getText()}: replace it by hand (${ts.SyntaxKind[parent.kind]})`,
    };
  }
  const commentProblem = comment && addComment(editor, node, comment);
  return {
    list,
    problem: commentProblem ? `${place}: ${commentProblem}` : undefined,
  };
}

/** The lines of a comment without slashes and indentation. */
function getCommentLines(comment: string): string[] {
  return comment
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.startsWith('//'))
    .map(line => line.replace(/^\/\/ ?/, ''));
}

export default replaceReference;
export {getCommentLines};
export type {Outcome, Replacement};
