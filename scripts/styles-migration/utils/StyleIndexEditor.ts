/** Reads and moves the keys of `src/styles/index.ts` as blocks of text: the comment above a key, the key and its comma. */
import ts from 'typescript';
import {getPropertyName, unwrap} from '../../utils/StyleUsage';
import type SourceEditor from './SourceEditor';

const STYLE_INDEX = 'src/styles/index.ts';

type StyleBlock = {
  name: string;
  property: ts.ObjectLiteralElementLike;
  /** Where the block starts: the blank line above it, if there is one, then its comment. */
  start: number;
  end: number;
  /** The comment right above the key, without what is above a blank line. */
  comment: string;
  /** The property itself with its comma. */
  code: string;
};

/** The object literal behind `const <name> = (theme) => ...`. */
function findStyleObject(
  sourceFile: ts.SourceFile,
  name: string,
): {
  statement: ts.VariableStatement;
  arrow: ts.ArrowFunction;
  literal: ts.ObjectLiteralExpression;
} | null {
  for (const statement of sourceFile.statements) {
    const declaration = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations.at(0)
      : undefined;
    if (
      ts.isVariableStatement(statement) &&
      declaration?.name.getText() === name &&
      declaration.initializer &&
      ts.isArrowFunction(declaration.initializer)
    ) {
      const arrow = declaration.initializer;
      let body = unwrap(arrow.body as ts.Expression);
      if (ts.isCallExpression(body) && body.arguments.length === 1) {
        body = unwrap(body.arguments[0]);
      }
      if (ts.isObjectLiteralExpression(body)) {
        return {statement, arrow, literal: body};
      }
    }
  }
  return null;
}

function getStyleBlocks(
  editor: SourceEditor,
  literal: ts.ObjectLiteralExpression,
): StyleBlock[] {
  const {text} = editor;
  return literal.properties.flatMap(property => {
    const name = getPropertyName(property);
    if (!name) {
      return [];
    }
    const codeStart = property.getStart();
    const codeEnd =
      text.charAt(property.end) === ',' ? property.end + 1 : property.end;
    const firstLine = editor.getLineEnd(property.pos);
    const above = text.slice(firstLine, editor.getLineStart(codeStart));
    // A paragraph above a blank line is about the section, not about this key.
    const paragraphs = above.split(/\n(?=[ \t]*\n)/);
    const comment = (paragraphs.at(-1) ?? '').replace(/^\s*\n/, '');
    const commentStart = editor.getLineStart(codeStart) - comment.length;
    const blankLine = /\n[ \t]*\n$/.exec(text.slice(0, commentStart));
    return [
      {
        name,
        property,
        start: blankLine
          ? commentStart - (blankLine[0].length - 1)
          : commentStart,
        end: editor.getLineEnd(codeEnd),
        comment,
        code: text.slice(codeStart, codeEnd),
      },
    ];
  });
}

export default getStyleBlocks;
export {STYLE_INDEX, findStyleObject};
export type {StyleBlock};
