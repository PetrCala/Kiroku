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
 * `bun test` says nothing about a file it doesn't recognize as a test, or one
 * that registers no test. Either would leave the suite green with less in it.
 */
describe('test files', () => {
  it('have a name that bun test picks up', () => {
    expect(FILES.length).toBeGreaterThan(0);
    expect(
      namesOf(FILES.filter(file => !/\.(test|spec)\.[jt]sx?$/.test(file))),
    ).toEqual([]);
  });

  it('contain at least one test', () => {
    const hasTest = /^\s*(?:test|it)(?:\.\w+)*\s*[(`<]/m;
    expect(
      namesOf(
        FILES.filter(file => !hasTest.test(fs.readFileSync(file, 'utf8'))),
      ),
    ).toEqual([]);
  });
});
