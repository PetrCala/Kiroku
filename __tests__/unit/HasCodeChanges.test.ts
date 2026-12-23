/**
 * @jest-environment node
 */

/**
 * Guards `.github/scripts/hasCodeChanges.sh`, which lets the required checks
 * stop early on a pull request that only touches docs. A wrong "false" would
 * merge unchecked code, so everything uncertain has to come out as "true".
 *
 * The script runs for real, in a throwaway repository whose HEAD is a merge
 * commit like the one GitHub checks out for a pull request.
 */

import {execFileSync, spawnSync} from 'child_process';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import {dirname, join} from 'path';

const SCRIPT = join(
  __dirname,
  '..',
  '..',
  '.github',
  'scripts',
  'hasCodeChanges.sh',
);

let repo: string;

function git(...args: string[]) {
  execFileSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args],
    {cwd: repo, stdio: 'pipe'},
  );
}

function write(file: string, content: string) {
  mkdirSync(dirname(join(repo, file)), {recursive: true});
  writeFileSync(join(repo, file), content);
}

function hasCodeChanges(event = 'pull_request') {
  const child = spawnSync(SCRIPT, [], {
    cwd: repo,
    encoding: 'utf8',
    env: {...process.env, GITHUB_EVENT_NAME: event},
  });
  expect(child.status).toBe(0);
  return child.stdout.trim();
}

/** Check out a merge of a branch that changes `files` into a moved-on master. */
function mergePullRequest(change: () => void) {
  git('switch', '-qc', 'pr');
  change();
  git('add', '-A');
  git('commit', '-qm', 'pr');
  git('switch', '-q', 'master');
  // Code that lands on master meanwhile isn't this pull request's change.
  write('lib/other.ts', 'master moved on');
  git('add', '-A');
  git('commit', '-qm', 'other');
  git('merge', '-q', '--no-ff', '-m', 'merge', 'pr');
}

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), 'has-code-changes-'));
  git('init', '-qb', 'master');
  write('src/a.ts', 'export default 1;\n');
  write('docs/a.md', 'a\n');
  git('add', '-A');
  git('commit', '-qm', 'init');
});

afterEach(() => {
  rmSync(repo, {recursive: true, force: true});
});

describe('hasCodeChanges.sh', () => {
  it('finds no code in docs and agent notes', () => {
    mergePullRequest(() => {
      [
        'docs/a.md',
        'docs/příklad.md',
        'contributingGuides/STYLE.md',
        '.claude/rules/navigation.md',
        '.claude/settings.json',
        '.claude/skills/translate/review-categories.txt',
        '.cursor/rules/a.mdc',
        'docs/images/a.png',
        'contributingGuides/a.svg',
        'README.md',
      ].forEach(file => write(file, 'changed'));
    });
    expect(hasCodeChanges()).toBe('false');
  });

  it.each([
    'src/a.ts',
    'src/languages/context/cs_cz.md',
    '.claude/scripts/bun-version.sh',
    '.claude/hooks/a.ts',
    '.claude/skills/a/b.mjs',
    'docs/examples/a.ts',
    'docs/a.test.tsx',
    'docs/package.json',
    'contributingGuides/a.js',
    '.github/workflows/test.yml',
    'package.json',
    'docsite/a.md',
  ])('counts %s as code, next to a docs change', file => {
    mergePullRequest(() => {
      write('docs/a.md', 'changed');
      write(file, 'changed');
    });
    expect(hasCodeChanges()).toBe('true');
  });

  it('counts code that was deleted or moved into docs', () => {
    mergePullRequest(() => git('mv', 'src/a.ts', 'docs/a.ts'));
    expect(hasCodeChanges()).toBe('true');
  });

  it('runs every check when it cannot tell', () => {
    // No merge commit.
    write('docs/a.md', 'changed');
    git('commit', '-qam', 'docs');
    expect(hasCodeChanges()).toBe('true');

    mergePullRequest(() => write('docs/a.md', 'changed again'));
    expect(hasCodeChanges('push')).toBe('true');
    expect(hasCodeChanges()).toBe('false');
  });
});
