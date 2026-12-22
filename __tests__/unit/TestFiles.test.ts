import fs from 'fs';
import path from 'path';

const TESTS = path.resolve(__dirname, '..');

/** The folders the runner looks in; see bunfig.toml. */
const FILES = ['actions', 'ui', 'unit']
  .map(folder => path.join(TESTS, folder))
  .filter(folder => fs.existsSync(folder))
  .flatMap(folder =>
    fs
      .readdirSync(folder, {encoding: 'utf8', recursive: true})
      .map(file => path.join(folder, file)),
  )
  .filter(file => /\.[jt]sx?$/.test(file));

const namesOf = (files: string[]) =>
  files.map(file => path.relative(TESTS, file));

/**
 * A skipped test or block, up to the line that closes it. The formatter puts
 * that line at the same indentation as the first.
 */
const SKIPPED =
  /^( *)(?:x(?:describe|it|test)|(?:describe|it|test)(?:\.\w+)*\.(?:skip|todo))\b(?:.*\);$|[\s\S]*?^\1\S*\);$)/gm;
const TEST = /^\s*(?:test|it)(?:\.\w+)*\s*[(`<]/m;

const runsATest = (source: string) => TEST.test(source.replace(SKIPPED, ''));

/**
 * `bun test` says nothing about a file it doesn't recognize as a test, or one
 * that runs no test. Either would leave the suite green with less in it.
 */
describe('test files', () => {
  it('have a name that bun test picks up', () => {
    expect(FILES.length).toBeGreaterThan(0);
    expect(
      namesOf(FILES.filter(file => !/\.(test|spec)\.[jt]sx?$/.test(file))),
    ).toEqual([]);
  });

  it('contain at least one test that is not skipped', () => {
    expect(
      namesOf(FILES.filter(file => !runsATest(fs.readFileSync(file, 'utf8')))),
    ).toEqual([]);
  });

  it.each([
    ['a test', "it('a', () => {\n  b();\n});\n", true],
    ['a table', "it.each([\n  1,\n])('a %s', () => {});\n", true],
    ['no test', "describe('a', () => {});\n", false],
    ['a skipped line', "it.skip('a', () => {});\n", false],
    ['a todo', "it.todo('a');\n", false],
    ['a skipped test', "xit('a', () => {\n  b();\n});\n", false],
    [
      'a skipped block',
      "describe.skip('a', () => {\n  it('b', () => {\n    c();\n  });\n});\n",
      false,
    ],
    [
      'a skipped test before another',
      "describe('a', () => {\n  it.skip('b', () => {\n    c();\n  });\n\n  it('d', () => {});\n});\n",
      true,
    ],
    [
      'a skipped table',
      "it.skip.each([\n  [1],\n])('a %s', () => {\n  b();\n});\n",
      false,
    ],
  ])('are read right: %s', (_, source, expected) => {
    expect(runsATest(source)).toBe(expected);
  });
});
