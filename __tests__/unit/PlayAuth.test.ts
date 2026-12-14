/**
 * @jest-environment node
 */

/**
 * Guards how `scripts/play.mjs` signs in (see "Auth" in its header comment):
 * the keyless gcloud impersonation comes before the passphrase, is skipped
 * when CI is set or a key is named, and falls back with its reason printed.
 *
 * The script is an ESM `.mjs` outside the Jest transform, so it runs in a
 * child Node process, against a fake Play API and a fake `gcloud` on PATH.
 */

import {spawnSync} from 'child_process';
import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'fs';
import {tmpdir} from 'os';
import {join} from 'path';
import {pathToFileURL} from 'url';

const REPO_ROOT = join(__dirname, '..', '..');
const SCRIPT = join(REPO_ROOT, 'scripts', 'play.mjs');
const DEFAULT_ACCOUNT =
  'fastlane-kiroku@alcohol-tracker-db.iam.gserviceaccount.com';
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher';

type Result = {token: string | null; reason: string | null};

/** Calls impersonatedAccessToken with a stand-in for spawnSync. */
function impersonate(answer: Record<string, unknown>) {
  const code = `
    import * as lib from ${JSON.stringify(pathToFileURL(SCRIPT).href)};
    import fs from 'node:fs';
    const answer = JSON.parse(fs.readFileSync(0, 'utf8'));
    let seen;
    const run = (cmd, args) => {
      seen = [cmd, ...args];
      if (answer.errorCode) {
        const error = new Error('spawn failed');
        error.code = answer.errorCode;
        return {error};
      }
      return answer;
    };
    const result = lib.impersonatedAccessToken('reader@example.test', {run});
    console.log(JSON.stringify({result, seen}));
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', code],
    {input: JSON.stringify(answer), encoding: 'utf8'},
  );
  if (child.status !== 0) {
    throw new Error(child.stderr);
  }
  return JSON.parse(child.stdout) as {result: Result; seen: string[]};
}

describe('impersonatedAccessToken', () => {
  it('returns the token gcloud prints for the account and scope', () => {
    const {result, seen} = impersonate({status: 0, stdout: 'ya29.abc\n'});
    expect(result).toEqual({token: 'ya29.abc', reason: null});
    expect(seen).toEqual(
      expect.arrayContaining([
        'gcloud',
        'print-access-token',
        '--impersonate-service-account=reader@example.test',
        `--scopes=${SCOPE}`,
      ]),
    );
  });

  it('gives the last line gcloud wrote to stderr as the reason', () => {
    const {result} = impersonate({
      status: 1,
      stdout: '',
      stderr: 'WARNING: something\nERROR: Permission denied\n',
    });
    expect(result).toEqual({token: null, reason: 'ERROR: Permission denied'});
  });

  it('says so when gcloud is not installed', () => {
    const {result} = impersonate({errorCode: 'ENOENT'});
    expect(result).toEqual({token: null, reason: 'gcloud is not installed'});
  });

  it('refuses output that cannot be a token', () => {
    const {result} = impersonate({status: 0, stdout: 'two words\n'});
    expect(result.token).toBeNull();
  });
});

// With a plaintext key at the default path, the key wins and none of this runs.
const hasPlainKey = existsSync(
  join(REPO_ROOT, 'android', 'app', 'android-fastlane-json-key.json'),
);

(hasPlainKey ? describe.skip : describe)('signing in from a checkout', () => {
  let dir: string;
  let gcloudArgs: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'play-auth-'));
    gcloudArgs = join(dir, 'gcloud-args');
  });

  afterAll(() => {
    rmSync(dir, {recursive: true, force: true});
  });

  /** A `gcloud` that records its arguments, then prints or fails. */
  function fakeGcloud(fail: boolean) {
    const gcloud = join(dir, 'gcloud');
    writeFileSync(
      gcloud,
      [
        '#!/bin/sh',
        `printf '%s\\n' "$@" > '${gcloudArgs}'`,
        fail
          ? "echo 'ERROR: (gcloud.auth.print-access-token) Permission denied' >&2; exit 1"
          : "echo 'impersonated-token'",
        '',
      ].join('\n'),
    );
    chmodSync(gcloud, 0o755);
  }

  /** `rollout --json` with no key named, and `env` on top of a bare one. */
  function rollout(env: Record<string, string>, fail = false) {
    fakeGcloud(fail);
    rmSync(gcloudArgs, {force: true});
    const log = join(dir, 'calls.json');
    rmSync(log, {force: true});
    const code = `
      import fs from 'node:fs';
      const input = JSON.parse(fs.readFileSync(0, 'utf8'));
      const calls = [];
      const answer = body => new Response(JSON.stringify(body));
      globalThis.fetch = async (url, init = {}) => {
        calls.push({url: String(url), auth: init.headers?.Authorization});
        if (String(url).includes('/token')) return answer({access_token: 'minted'});
        if (String(url).endsWith('/edits')) return answer({id: 'e1'});
        return answer({track: 'production', releases: []});
      };
      process.on('exit', () => fs.writeFileSync(input.log, JSON.stringify(calls)));
      process.argv = [process.execPath, input.script, 'rollout', '--json'];
      await import(${JSON.stringify(pathToFileURL(SCRIPT).href)});
    `;
    const child = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', code],
      {
        input: JSON.stringify({log, script: SCRIPT}),
        encoding: 'utf8',
        // No gpg on PATH, and a passphrase so nothing prompts: falling back
        // to the key fails fast with "Could not run gpg".
        env: {
          NODE_ENV: 'test',
          PATH: dir,
          LARGE_SECRET_PASSPHRASE: 'unused',
          ...env,
        },
      },
    );
    let calls: Array<{url: string; auth?: string}> = [];
    try {
      calls = JSON.parse(readFileSync(log, 'utf8')) as typeof calls;
    } catch {
      // The command failed before it called anything.
    }
    return {
      status: child.status,
      stdout: child.stdout,
      stderr: child.stderr,
      calls,
      gcloud: existsSync(gcloudArgs)
        ? readFileSync(gcloudArgs, 'utf8').trim().split('\n')
        : null,
    };
  }

  it('signs in through gcloud without a key or a passphrase', () => {
    const r = rollout({});
    expect(r.status).toBe(0);
    expect(r.gcloud).toEqual(
      expect.arrayContaining([
        `--impersonate-service-account=${DEFAULT_ACCOUNT}`,
        `--scopes=${SCOPE}`,
      ]),
    );
    expect(r.calls.length).toBeGreaterThan(0);
    expect(r.calls.every(c => c.auth === 'Bearer impersonated-token')).toBe(
      true,
    );
    // `--json` output stays parseable.
    expect(JSON.parse(r.stdout)).toMatchObject({track: 'production'});
  });

  it('impersonates PLAY_IMPERSONATE when it is set', () => {
    const r = rollout({PLAY_IMPERSONATE: 'reader@example.test'});
    expect(r.status).toBe(0);
    expect(r.gcloud).toContain(
      '--impersonate-service-account=reader@example.test',
    );
  });

  it('prints why gcloud refused, then falls back to the key', () => {
    const r = rollout({}, true);
    expect(r.stderr).toContain(
      `Keyless sign-in as ${DEFAULT_ACCOUNT} failed (ERROR: (gcloud.auth.print-access-token) Permission denied). Falling back to the key.`,
    );
    expect(r.stderr).toContain('Could not run gpg');
    expect(r.status).toBe(1);
    expect(r.calls).toEqual([]);
  });

  it.each([
    ['CI is set', {CI: 'true'}],
    ['PLAY_IMPERSONATE is none', {PLAY_IMPERSONATE: 'none'}],
  ])('goes straight to the key when %s', (_, env) => {
    const r = rollout(env);
    expect(r.gcloud).toBeNull();
    expect(r.stderr).toContain('Could not run gpg');
    expect(r.status).toBe(1);
  });

  it('uses PLAY_ACCESS_TOKEN before gcloud, outside CI too', () => {
    const r = rollout({PLAY_ACCESS_TOKEN: 'ya29.from-wif'});
    expect(r.status).toBe(0);
    expect(r.gcloud).toBeNull();
    expect(r.calls.length).toBeGreaterThan(0);
    expect(r.calls.every(c => c.auth === 'Bearer ya29.from-wif')).toBe(true);
  });
});
