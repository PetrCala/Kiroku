/**
 * @jest-environment node
 */

/**
 * Guards the staged rollout commands of `scripts/play.mjs` (see "Ramping a
 * staged rollout" in contributingGuides/philosophies/DEPLOYING.md). They act on
 * the live production track, so what matters is that nothing is committed
 * without --yes and that halting changes the status and nothing else.
 *
 * The whole command runs in a child Node process against a fake Play API, with
 * a throwaway key or a PLAY_ACCESS_TOKEN.
 */

import {spawnSync} from 'child_process';
import {generateKeyPairSync} from 'crypto';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import {join} from 'path';
import {pathToFileURL} from 'url';

const REPO_ROOT = join(__dirname, '..', '..');
const SCRIPT = join(REPO_ROOT, 'scripts', 'play.mjs');

type Release = {
  name: string;
  versionCodes: string[];
  status: string;
  userFraction?: number;
  releaseNotes?: Array<{language: string; text: string}>;
};

const completed: Release = {
  name: '1.2.2-4',
  versionCodes: ['1001020204'],
  status: 'completed',
};
const staged: Release = {
  name: '1.2.3-7',
  versionCodes: ['1001020307'],
  status: 'inProgress',
  userFraction: 0.05,
  releaseNotes: [{language: 'en-US', text: 'Fixes.'}],
};
const halted: Release = {...staged, status: 'halted'};

let dir: string;
let keyPath: string;

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'play-rollout-'));
  keyPath = join(dir, 'key.json');
  writeFileSync(
    keyPath,
    JSON.stringify({
      client_email: 'publisher@example.test',
      private_key: generateKeyPairSync('rsa', {modulusLength: 2048})
        .privateKey.export({type: 'pkcs8', format: 'pem'})
        .toString(),
    }),
  );
});

afterAll(() => {
  rmSync(dir, {recursive: true, force: true});
});

/**
 * Runs the command line with `releases` on the production track. `env` is
 * added to the child's environment; `key` replaces the throwaway key path.
 */
function play(
  args: string[],
  releases: Release[] = [staged, completed],
  {env = {}, key}: {env?: Record<string, string>; key?: string} = {},
) {
  const log = join(dir, 'calls.json');
  rmSync(log, {force: true});
  const code = `
    import fs from 'node:fs';
    const input = JSON.parse(fs.readFileSync(0, 'utf8'));
    const calls = [];
    let minted = 0;
    let track = {track: 'production', releases: input.releases};
    const answer = body => new Response(JSON.stringify(body));
    globalThis.fetch = async (url, init = {}) => {
      if (String(url).includes('/token')) {
        minted++;
        return answer({access_token: 'minted'});
      }
      const path = new URL(url).pathname.split('/com.alcohol_tracker')[1];
      calls.push({
        call: init.method + ' ' + path,
        auth: init.headers?.Authorization,
        body: init.method === 'PUT' ? JSON.parse(init.body) : undefined,
      });
      if (path === '/edits') {
        return answer({id: 'e1'});
      }
      if (init.method === 'PUT') {
        track = JSON.parse(init.body);
      }
      // \`ramp\` goes through \`promote\`, which lists every track.
      if (path.endsWith('/tracks')) {
        return answer({tracks: [track]});
      }
      return answer(path.includes('/tracks/') ? track : {});
    };
    process.on('exit', () =>
      fs.writeFileSync(input.log, JSON.stringify({calls, minted})),
    );
    process.argv = [process.execPath, input.script, ...input.args];
    await import(${JSON.stringify(pathToFileURL(SCRIPT).href)});
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', code],
    {
      input: JSON.stringify({
        releases,
        log,
        script: SCRIPT,
        args: [...args, '--key', key ?? keyPath],
      }),
      encoding: 'utf8',
      env: {NODE_ENV: 'test', PATH: '', ...env},
    },
  );
  let calls: Array<{
    call: string;
    auth?: string;
    body?: {releases: Release[]};
  }> = [];
  let minted = 0;
  try {
    ({calls, minted} = JSON.parse(readFileSync(log, 'utf8')) as {
      calls: typeof calls;
      minted: number;
    });
  } catch {
    // The command failed before it called anything.
  }
  return {
    status: child.status,
    stdout: child.stdout,
    stderr: child.stderr,
    calls: calls.map(c => c.call),
    auth: [...new Set(calls.map(c => c.auth))],
    minted,
    put: calls.find(c => c.body)?.body?.releases,
  };
}

const committed = (calls: string[]) => calls.includes('POST /edits/e1:commit');

describe.each([
  ['halt', staged, halted],
  ['resume', halted, staged],
])('%s', (command, before, after) => {
  it('is a dry run without --yes: validated, then thrown away', () => {
    const result = play([command], [before, completed]);
    expect(result.status).toBe(0);
    expect(result.calls).toContain('POST /edits/e1:validate');
    expect(committed(result.calls)).toBe(false);
    expect(result.calls).toContain('DELETE /edits/e1');
    expect(result.stdout).toContain('Nothing changed on Play');
  });

  it('changes the status and nothing else, in one edit', () => {
    const result = play([command, '--yes'], [before, completed]);
    expect(result.status).toBe(0);
    expect(result.put).toEqual([after, completed]);
    expect(committed(result.calls)).toBe(true);
    expect(result.calls.filter(c => c === 'POST /edits')).toHaveLength(1);
  });

  it.each([
    ['nothing is staged', [completed], []],
    ['it is already done', [after, completed], []],
    [
      'another build is staged',
      [before, completed],
      ['--version-code', '1.2.3-8'],
    ],
  ])('does nothing, without failing, when %s', (_, releases, extra) => {
    const result = play([command, '--yes', ...extra], releases);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('nothing to do');
    expect(result.put).toBeUndefined();
    expect(committed(result.calls)).toBe(false);
  });
});

describe('ramp', () => {
  it('leaves a halted rollout alone', () => {
    const result = play(['ramp', '--complete', '--yes'], [halted, completed]);
    expect(result.status).toBe(0);
    expect(result.put).toBeUndefined();
    expect(committed(result.calls)).toBe(false);
  });

  it('steps only the build it was asked to step', () => {
    expect(
      play(['ramp', '--version-code', '1001020399', '--yes']).put,
    ).toBeUndefined();
    expect(
      play(['ramp', '--version-code', '1001020307', '--yes']).put?.[0],
    ).toMatchObject({status: 'inProgress', userFraction: 0.1});
  });
});

describe('rollout', () => {
  it.each([
    [
      'the staged build',
      [staged, completed],
      {
        status: 'inProgress',
        versionCode: '1001020307',
        version: '1.2.3-7',
        userFraction: 0.05,
      },
    ],
    [
      'no rollout',
      [completed],
      {status: null, versionCode: null, version: null, userFraction: null},
    ],
  ])('prints %s as one JSON object', (_, releases, expected) => {
    const result = play(['rollout', '--json'], releases);
    expect(JSON.parse(result.stdout)).toEqual({
      track: 'production',
      ...expected,
    });
    expect(committed(result.calls)).toBe(false);
  });
});

describe('arguments', () => {
  it.each([
    [['halt', '--track', 'internal']],
    [['resume', '--version-code', 'latest']],
  ])('are checked before Play is called: %j', args => {
    const result = play(args);
    expect(result.status).toBe(1);
    expect(result.calls).toEqual([]);
  });
});

describe('auth', () => {
  const missingKey = () => join(dir, 'no-such-key.json');

  it('uses PLAY_ACCESS_TOKEN and reads no key, even with --key', () => {
    const result = play(['halt'], [staged, completed], {
      env: {PLAY_ACCESS_TOKEN: 'ya29.from-wif\n'},
      key: missingKey(),
    });
    expect(result.status).toBe(0);
    expect(result.minted).toBe(0);
    expect(result.auth).toEqual(['Bearer ya29.from-wif']);
    expect(result.stdout).toContain('Signed in with PLAY_ACCESS_TOKEN');
  });

  it('keeps rollout --json parseable with a token', () => {
    const result = play(['rollout', '--json'], [staged, completed], {
      env: {PLAY_ACCESS_TOKEN: 'ya29.from-wif'},
      key: missingKey(),
    });
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({status: 'inProgress'});
  });

  it('falls back to the key without PLAY_ACCESS_TOKEN', () => {
    const result = play(['rollout', '--json']);
    expect(result.status).toBe(0);
    expect(result.minted).toBe(1);
    expect(result.auth).toEqual(['Bearer minted']);
  });

  it.each([
    ['empty', ' \n', 'PLAY_ACCESS_TOKEN is set but empty.'],
    [
      'malformed',
      'secret token',
      'PLAY_ACCESS_TOKEN has characters a token cannot have.',
    ],
  ])(
    'stops when the token is %s, without trying the key or printing it',
    (_, token, message) => {
      const result = play(['rollout', '--json'], [staged, completed], {
        env: {PLAY_ACCESS_TOKEN: token},
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain(message);
      expect(result.stderr).not.toContain('secret');
      expect(result.minted).toBe(0);
      expect(result.calls).toEqual([]);
    },
  );
});
