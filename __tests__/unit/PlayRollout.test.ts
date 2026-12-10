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
 * a throwaway key.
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

/** Runs the command line with `releases` on the production track. */
function play(args: string[], releases: Release[] = [staged, completed]) {
  const log = join(dir, 'calls.json');
  rmSync(log, {force: true});
  const code = `
    import fs from 'node:fs';
    const input = JSON.parse(fs.readFileSync(0, 'utf8'));
    const calls = [];
    let track = {track: 'production', releases: input.releases};
    const answer = body => new Response(JSON.stringify(body));
    globalThis.fetch = async (url, init = {}) => {
      if (String(url).includes('/token')) {
        return answer({access_token: 'minted'});
      }
      const path = new URL(url).pathname.split('/com.alcohol_tracker')[1];
      calls.push({
        call: init.method + ' ' + path,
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
    process.on('exit', () => fs.writeFileSync(input.log, JSON.stringify(calls)));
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
        args: [...args, '--key', keyPath],
      }),
      encoding: 'utf8',
      env: {NODE_ENV: 'test', PATH: ''},
    },
  );
  let calls: Array<{call: string; body?: {releases: Release[]}}> = [];
  try {
    calls = JSON.parse(readFileSync(log, 'utf8')) as typeof calls;
  } catch {
    // The command failed before it called anything.
  }
  return {
    status: child.status,
    stdout: child.stdout,
    stderr: child.stderr,
    calls: calls.map(c => c.call),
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
