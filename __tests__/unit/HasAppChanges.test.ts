/**
 * @jest-environment node
 */

/**
 * Guards `.github/scripts/hasAppChanges.sh`, which lets preDeploy.yml hold back
 * the staging deploy of a merge without app changes. A wrong "false" keeps a
 * real change from testers, so everything uncertain has to come out as "true".
 *
 * The script runs for real, against a fake `gh` on PATH.
 */

import {spawnSync} from 'child_process';
import {chmodSync, mkdtempSync, rmSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import {join} from 'path';

const SCRIPT = join(
  __dirname,
  '..',
  '..',
  '.github',
  'scripts',
  'hasAppChanges.sh',
);

// Answers the two calls the script makes: the file list and the file count.
const FAKE_GH = `#!/usr/bin/env bash
case "$*" in
  */files*) printf '%s' "$FAKE_FILES"; exit "$FAKE_FILES_EXIT" ;;
  *) printf '%s' "$FAKE_COUNT" ;;
esac
`;

type Answer = {
  /** Changed paths, or [new path, old path] for a rename */
  files: Array<string | [string, string]>;
  count?: number;
  filesExit?: number;
  pullRequest?: string;
};

let bin: string;

beforeAll(() => {
  bin = mkdtempSync(join(tmpdir(), 'has-app-changes-'));
  writeFileSync(join(bin, 'gh'), FAKE_GH);
  chmodSync(join(bin, 'gh'), 0o755);
});

afterAll(() => {
  rmSync(bin, {recursive: true, force: true});
});

function hasAppChanges({
  files,
  count = files.length,
  filesExit = 0,
  pullRequest = '1',
}: Answer) {
  const lines = files.map(file =>
    typeof file === 'string' ? `${file}\t` : file.join('\t'),
  );
  const child = spawnSync(SCRIPT, [pullRequest], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: 'PetrCala/Kiroku',
      FAKE_FILES: lines.join('\n'),
      FAKE_FILES_EXIT: String(filesExit),
      FAKE_COUNT: String(count),
    },
  });
  expect(child.status).toBe(0);
  return child.stdout.trim();
}

describe('hasAppChanges.sh', () => {
  it('finds no app changes in tests, docs, CI and agent config', () => {
    const files = [
      '.github/workflows/test.yml',
      '.claude/rules/navigation.md',
      '.cursor/rules/a.mdc',
      'docs/sessions-v2.md',
      'contributingGuides/STYLE.md',
      '__tests__/unit/Color.test.ts',
      '__mocks__/fs.ts',
      'e2e/web/smoke.spec.ts',
      'jest/setup.ts',
      'README.md',
    ];
    expect(hasAppChanges({files})).toBe('false');
  });

  it.each([
    'src/App.tsx',
    'src/libs/README.md',
    'src/docs/a.ts',
    'scripts/applyPatches.sh',
    'patches/a.patch',
    'package.json',
    'jest.config.js',
    'docsite/a.ts',
    'some-new-folder/a.ts',
  ])('counts %s as an app change', file => {
    expect(hasAppChanges({files: ['docs/a.md', file]})).toBe('true');
  });

  it('counts a file moved out of the app as an app change', () => {
    expect(hasAppChanges({files: [['docs/a.ts', 'src/a.ts']]})).toBe('true');
    expect(hasAppChanges({files: [['docs/b.md', 'docs/a.md']]})).toBe('false');
  });

  it('counts a file list it cannot trust as an app change', () => {
    const files = ['docs/a.md'];
    expect(hasAppChanges({files, filesExit: 1})).toBe('true');
    expect(hasAppChanges({files, count: 2})).toBe('true');
    expect(hasAppChanges({files: []})).toBe('true');
    expect(hasAppChanges({files, pullRequest: ''})).toBe('true');
  });
});
