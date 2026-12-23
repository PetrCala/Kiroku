/** Edits a source file by position, so that whatever isn't edited keeps its bytes. */
import fs from 'fs';
import path from 'path';
import ts from 'typescript';

type Edit = {start: number; end: number; text: string};

class SourceEditor {
  readonly filePath: string;

  text: string;

  sourceFile: ts.SourceFile;

  private edits: Edit[] = [];

  private readonly originalText: string;

  constructor(
    root: string,
    readonly name: string,
  ) {
    this.filePath = path.join(root, name);
    this.originalText = fs.readFileSync(this.filePath, 'utf8');
    this.text = this.originalText;
    this.sourceFile = this.parse();
  }

  get isChanged(): boolean {
    return this.text !== this.originalText;
  }

  replace(start: number, end: number, text: string): void {
    const isTaken = this.edits.some(
      edit =>
        start < edit.end &&
        edit.start < end &&
        !(start === end || edit.start === edit.end),
    );
    if (isTaken) {
      throw new Error(`${this.name}: two edits touch position ${start}`);
    }
    this.edits.push({start, end, text});
  }

  /** Puts the collected edits into the text and parses it again. Positions from before don't count any more. */
  apply(): void {
    [...this.edits]
      .map((edit, index) => ({...edit, index}))
      .sort((a, b) => b.start - a.start || b.end - a.end || b.index - a.index)
      .forEach(({start, end, text}) => {
        this.text = `${this.text.slice(0, start)}${text}${this.text.slice(end)}`;
      });
    this.edits = [];
    this.sourceFile = this.parse();
  }

  save(): void {
    if (this.edits.length > 0) {
      this.apply();
    }
    if (this.isChanged) {
      fs.writeFileSync(this.filePath, this.text);
    }
  }

  getLine(position: number): number {
    return this.sourceFile.getLineAndCharacterOfPosition(position).line + 1;
  }

  /** The end of the line that `position` is on, with its line break. */
  getLineEnd(position: number): number {
    const index = this.text.indexOf('\n', position);
    return index < 0 ? this.text.length : index + 1;
  }

  getLineStart(position: number): number {
    return this.text.lastIndexOf('\n', position - 1) + 1;
  }

  private parse(): ts.SourceFile {
    return ts.createSourceFile(
      this.filePath,
      this.text,
      ts.ScriptTarget.Latest,
      true,
      this.filePath.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
  }
}

export default SourceEditor;
