/**
 * @jest-environment node
 */

/**
 * Guards `scripts/crashlytics.mjs gate`, which decides whether a staged rollout
 * may go on (see contributingGuides/CRASHLYTICS.md). A wrong pass ships a crash
 * to more people, so the answers it cannot read are covered too.
 *
 * As in Crashlytics.test.ts the script runs in a child Node process. Here the
 * whole command runs and only the network is faked. The ids and versions are
 * made up.
 */

import {spawnSync} from 'child_process';
import {generateKeyPairSync} from 'crypto';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'fs';
import {tmpdir} from 'os';
import {join} from 'path';
import {pathToFileURL} from 'url';

const REPO_ROOT = join(__dirname, '..', '..');
const SCRIPT = join(REPO_ROOT, 'scripts', 'crashlytics.mjs');

type Issue = {
  issueId: string;
  type: string;
  state: string;
  firstSeenVersion: string | null;
  eventCount: number;
  usersAffected: number;
};

type Verdict = Record<
  'blocking' | 'accepted' | 'belowThreshold' | 'olderRelease' | 'newAnrs',
  Issue[]
>;

/** Runs `body` in a Node process with the script's exports as `lib`. */
function run<T>(body: string, input: unknown = null): T {
  const code = `
    import * as lib from ${JSON.stringify(pathToFileURL(SCRIPT).href)};
    import fs from 'node:fs';
    const input = JSON.parse(fs.readFileSync(0, 'utf8'));
    ${body}
  `;
  const child = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', code],
    {input: JSON.stringify(input), encoding: 'utf8'},
  );
  if (child.status !== 0) {
    throw new Error(child.stderr);
  }
  return JSON.parse(child.stdout) as T;
}

const issue = (id: string, fields: Partial<Issue> = {}): Issue => ({
  issueId: id,
  type: 'fatal',
  state: 'open',
  firstSeenVersion: '1.2.3-7',
  eventCount: 1,
  usersAffected: 1,
  ...fields,
});

const judge = (issues: Issue[], rule: Record<string, unknown> = {}) =>
  run<Verdict>(
    `console.log(JSON.stringify(lib.judgeRollout(
      input.issues, '1.2.3', {...lib.GATE_RULE, ...input.rule},
    )));`,
    {issues, rule},
  );

const ids = (issues: Issue[]) => issues.map(i => i.issueId);

describe('judgeRollout', () => {
  it('blocks on a fatal issue first seen in this release', () => {
    expect(ids(judge([issue('new')]).blocking)).toEqual(['new']);
  });

  // Android versions carry the build number, so a crash testers met on an
  // earlier build of the same release is still new to the public.
  it.each(['1.2.3-0', '1.2.3.4', '1.2.3'])(
    'counts any build of the release: %s',
    firstSeenVersion => {
      expect(
        ids(judge([issue('new', {firstSeenVersion})]).blocking),
      ).toHaveLength(1);
    },
  );

  it('does not block on a crash an earlier release already had', () => {
    const verdict = judge([issue('old', {firstSeenVersion: '1.2.2-30'})]);
    expect(verdict.blocking).toEqual([]);
    expect(ids(verdict.olderRelease)).toEqual(['old']);
  });

  it('accepts a muted issue, but not a closed one that still fires', () => {
    const verdict = judge([
      issue('muted', {state: 'muted'}),
      issue('closed', {state: 'closed'}),
    ]);
    expect(ids(verdict.accepted)).toEqual(['muted']);
    expect(ids(verdict.blocking)).toEqual(['closed']);
  });

  it('lists a new ANR without blocking, and ignores non-fatals', () => {
    const verdict = judge([
      issue('anr', {type: 'ANR'}),
      issue('old-anr', {type: 'ANR', firstSeenVersion: null}),
      issue('handled', {type: 'non-fatal'}),
    ]);
    expect(verdict.blocking).toEqual([]);
    expect(ids(verdict.newAnrs)).toEqual(['anr']);
  });

  it('blocks on ANRs once the rule says so', () => {
    const verdict = judge([issue('anr', {type: 'ANR'})], {
      blockingTypes: ['fatal', 'ANR'],
    });
    expect(ids(verdict.blocking)).toEqual(['anr']);
  });

  it('applies the thresholds', () => {
    const verdict = judge(
      [
        issue('one', {eventCount: 5, usersAffected: 1}),
        issue('two', {eventCount: 5, usersAffected: 2}),
      ],
      {minUsers: 2},
    );
    expect(ids(verdict.belowThreshold)).toEqual(['one']);
    expect(ids(verdict.blocking)).toEqual(['two']);
  });

  it('counts a listed issue once even when the counts are missing', () => {
    const verdict = judge([issue('zero', {eventCount: 0, usersAffected: 0})]);
    expect(ids(verdict.blocking)).toEqual(['zero']);
  });

  it.each([
    ['a fatal issue with no first version', {firstSeenVersion: null}],
    ['a fatal issue with an odd version', {firstSeenVersion: 'v2'}],
    ['a new issue of an unknown type', {type: 'unknown'}],
  ])('refuses to judge %s', (_, fields) => {
    expect(() => judge([issue('odd', fields)])).toThrow('Cannot judge');
  });
});

describe('matching the build', () => {
  const group = (displayVersion: string, buildVersion: string) => ({
    version: {
      displayVersion,
      buildVersion,
      displayName: `${displayVersion} (${buildVersion})`,
    },
    metrics: [{eventsCount: '3'}],
  });
  const match = (groups: unknown[], platform: string, version: string) =>
    run<{builds: Array<{displayName: string}>}>(
      `console.log(JSON.stringify(lib.matchBuilds(
        input.groups, lib.versionAliases(input.platform, input.version),
      )));`,
      {groups, platform, version},
    ).builds.map(b => b.displayName);
  const android = [
    group('1.2.3-7', '1001020307'),
    group('1.2.3-8', '1001020308'),
  ];
  const ios = [group('1.2.3', '1.2.3.7'), group('1.2.3', '1.2.3.8')];

  it.each(['1001020307', '1.2.3-7'])(
    'finds an Android build by %s',
    version => {
      expect(match(android, 'android', version)).toEqual([
        '1.2.3-7 (1001020307)',
      ]);
    },
  );

  it('finds an Android build whose build field changed its form', () => {
    expect(
      match([group('1.2.3-7', 'build-7')], 'android', '1001020307'),
    ).toEqual(['1.2.3-7 (build-7)']);
  });

  it('finds one iOS build, or every build of a version', () => {
    expect(match(ios, 'ios', '1.2.3.8')).toEqual(['1.2.3 (1.2.3.8)']);
    expect(match(ios, 'ios', '1.2.3')).toHaveLength(2);
  });

  it('matches nothing rather than a neighbour', () => {
    expect(match(android, 'android', '1001020309')).toEqual([]);
  });

  it.each([
    ['no name', [{version: {displayVersion: '1.2.3'}}]],
    ['renamed fields', [{version: {displayName: '1.2.3 (7)'}}]],
    ['no version at all', [{}]],
  ])('refuses a report with %s', (_, groups) => {
    expect(() => match(groups, 'android', '1001020307')).toThrow(
      'Unexpected topVersions response',
    );
  });
});

describe('gate command', () => {
  const versions = {
    groups: [
      {
        version: {
          displayVersion: '1.2.3-7',
          buildVersion: '1001020307',
          displayName: '1.2.3-7 (1001020307)',
        },
        metrics: [{eventsCount: '4'}],
      },
    ],
  };
  const reported = (id: string, firstSeenVersion: string) => ({
    issue: {
      id,
      title: 'SECRET-TITLE',
      subtitle: 'SECRET-SUBTITLE',
      errorType: 'FATAL',
      state: 'OPEN',
      firstSeenVersion,
      uri: `https://console.firebase.google.com/project/example/issues/${id}`,
    },
    metrics: [{eventsCount: '4', impactedUsersCount: '2'}],
  });

  type Answers = {versions?: unknown; issues?: unknown; status?: number};

  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'rollout-gate-'));
  });
  afterAll(() => {
    rmSync(dir, {recursive: true, force: true});
  });

  /** Runs the command line against these API answers. */
  function gate(
    answers: Answers,
    args = ['--platform', 'android', '--version', '1001020307'],
    env: Record<string, string> = {CRASHLYTICS_ACCESS_TOKEN: 'test-token'},
  ) {
    const report = join(dir, 'report.md');
    const requests = join(dir, 'requests.json');
    rmSync(report, {force: true});
    rmSync(requests, {force: true});
    const code = `
      import fs from 'node:fs';
      const input = JSON.parse(fs.readFileSync(0, 'utf8'));
      const requests = [];
      globalThis.fetch = async (url, init = {}) => {
        requests.push({url: String(url), body: String(init.body ?? '')});
        if (String(url).includes('/token')) {
          return new Response(JSON.stringify({access_token: 'minted'}));
        }
        const answer = String(url).includes('/topVersions')
          ? input.answers.versions
          : input.answers.issues;
        return new Response(JSON.stringify(answer ?? {}), {
          status: input.answers.status ?? 200,
        });
      };
      process.on('exit', () => fs.writeFileSync(input.requests, JSON.stringify(requests)));
      process.argv = [process.execPath, input.script, 'gate', ...input.args];
      await import(${JSON.stringify(pathToFileURL(SCRIPT).href)});
    `;
    const child = spawnSync(
      process.execPath,
      ['--input-type=module', '-e', code],
      {
        input: JSON.stringify({
          answers,
          requests,
          script: SCRIPT,
          args: [...args, '--report', report],
        }),
        encoding: 'utf8',
        env: {...env, NODE_ENV: 'test', PATH: ''},
      },
    );
    const read = (file: string) => {
      try {
        return readFileSync(file, 'utf8');
      } catch {
        return '';
      }
    };
    return {
      status: child.status,
      stdout: child.stdout,
      stderr: child.stderr,
      report: read(report),
      requests: JSON.parse(read(requests) || '[]') as Array<{
        url: string;
        body: string;
      }>,
    };
  }

  it('exits 2 and names the issues by id and link only', () => {
    const result = gate({
      versions,
      issues: {groups: [reported('abc123', '1.2.3-2')]},
    });
    expect(result.status).toBe(2);
    expect(result.report).toContain('**Rollout gate: BLOCK**');
    expect(result.report).toContain(
      '[abc123](<https://console.firebase.google.com/project/example/issues/abc123>)',
    );
    expect(result.report).toContain('events 4, users 2');
    expect(`${result.stdout}${result.report}`).not.toContain('SECRET');
  });

  it('asks for the events of that build alone', () => {
    const {requests} = gate({versions, issues: {groups: []}});
    const asked = new URL(requests[1].url);
    expect(asked.pathname).toContain('/reports/topIssues');
    expect(asked.searchParams.getAll('filter.version.displayNames')).toEqual([
      '1.2.3-7 (1001020307)',
    ]);
  });

  it('exits 0 when the crashes are older than the release', () => {
    const result = gate({
      versions,
      issues: {groups: [reported('abc123', '1.2.2-9')]},
    });
    expect(result.status).toBe(0);
    expect(result.report).toContain('**Rollout gate: PASS**');
  });

  it('passes a build with no data, and says it matched nothing', () => {
    const result = gate(
      {versions},
      ['--platform', 'android', '--version', '1001020399'],
      {CRASHLYTICS_ACCESS_TOKEN: 'test-token', GITHUB_ACTIONS: 'true'},
    );
    expect(result.status).toBe(0);
    expect(result.report).toContain('**Rollout gate: PASS (no data)**');
    expect(result.report).toContain(
      'Versions it does report: `1.2.3-7 (1001020307)`',
    );
    expect(result.stdout).toContain('::warning title=Rollout gate saw no data');
    expect(result.requests).toHaveLength(1);
  });

  it.each([
    ['the API fails', {versions, status: 500}],
    ['events have no issue behind them', {versions, issues: {}}],
    [
      'an issue has no metrics',
      {versions, issues: {groups: [{issue: {id: 'abc123'}}]}},
    ],
  ])('exits 1 with no verdict when %s', (_, answers) => {
    const result = gate(answers);
    expect(result.status).toBe(1);
    expect(result.report).toBe('');
  });

  it.each([
    ['no platform', ['--version', '1001020307']],
    ['no version', ['--platform', 'android']],
    ['a version that is not one', ['--platform', 'ios', '--version', 'latest']],
  ])('exits 1 on %s', (_, args) => {
    expect(gate({versions}, args).status).toBe(1);
  });

  it('exits 1 in a job with no credential', () => {
    const result = gate({versions}, undefined, {CI: 'true'});
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('CI is set');
  });

  it('mints a token from a service account key', () => {
    const keyPath = join(dir, 'key.json');
    writeFileSync(
      keyPath,
      JSON.stringify({
        client_email: 'reader@example.test',
        private_key: generateKeyPairSync('rsa', {modulusLength: 2048})
          .privateKey.export({type: 'pkcs8', format: 'pem'})
          .toString(),
      }),
    );
    const result = gate({versions, issues: {groups: []}}, undefined, {
      CI: 'true',
      CRASHLYTICS_KEY_JSON: keyPath,
    });
    const assertion = new URLSearchParams(result.requests[0].body).get(
      'assertion',
    );
    const claims = JSON.parse(
      Buffer.from(assertion?.split('.')[1] ?? '', 'base64').toString(),
    ) as {iss: string; scope: string};
    expect(claims).toMatchObject({
      iss: 'reader@example.test',
      scope: 'https://www.googleapis.com/auth/cloud-platform',
    });
    expect(result.requests).toHaveLength(2 + 1);
    expect(`${result.stdout}${result.stderr}`).not.toContain('minted');
  });
});
