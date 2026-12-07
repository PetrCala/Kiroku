/**
 * @jest-environment node
 */

/**
 * Guards `scripts/crashlytics.mjs`, the read-only Crashlytics reader (see
 * contributingGuides/CRASHLYTICS.md).
 *
 * The script is an ESM `.mjs` outside the Jest transform, so its exports are
 * exercised in a child Node process. The fixture mirrors the shape of a
 * v1alpha `topIssues` report with made-up values.
 */

import {spawnSync} from 'child_process';
import {readFileSync} from 'fs';
import {join} from 'path';
import {pathToFileURL} from 'url';

const REPO_ROOT = join(__dirname, '..', '..');
const SCRIPT = join(REPO_ROOT, 'scripts', 'crashlytics.mjs');
const fixture = JSON.parse(
  readFileSync(
    join(REPO_ROOT, '__tests__', 'fixtures', 'crashlyticsTopIssues.json'),
    'utf8',
  ),
) as {groups: unknown[]};

type Issue = {
  issueId: string;
  title: string;
  subtitle: string;
  type: string;
  platform: string;
  firstSeenVersion: string | null;
  lastSeenVersion: string | null;
  eventCount: number;
  usersAffected: number;
  state: string;
  consoleUrl: string | null;
};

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

const normalize = (groups: unknown) =>
  run<Issue[]>(
    `console.log(JSON.stringify(lib.normalizeIssues(input, 'android')));`,
    groups,
  );

describe('normalizeIssues', () => {
  it('flattens a report group into one record', () => {
    expect(normalize(fixture.groups)[0]).toEqual({
      issueId: 'aaaa',
      title: 'ExampleActivity.java line 42',
      subtitle: 'java.lang.IllegalStateException - example state',
      type: 'fatal',
      platform: 'android',
      firstSeenVersion: '1.2.0-3',
      lastSeenVersion: '1.3.0-1',
      eventCount: 12,
      usersAffected: 3,
      state: 'open',
      consoleUrl:
        'https://console.firebase.google.com/project/example/crashlytics/issues/aaaa',
    });
  });

  it('names every error type and state', () => {
    expect(normalize(fixture.groups).map(i => [i.type, i.state])).toEqual([
      ['fatal', 'open'],
      ['non-fatal', 'muted'],
      ['ANR', 'closed'],
    ]);
  });

  it('keeps untrusted text on one line with no control characters', () => {
    expect(normalize(fixture.groups)[1].title).toBe(
      'Handled [2J error fatal ios users 999',
    );
  });

  it('bounds a long title', () => {
    const [issue] = normalize([
      {metrics: [{}], issue: {id: 'long', title: 'x'.repeat(1000)}},
    ]);
    expect(issue.title).toHaveLength(300);
    expect(issue.title.endsWith('...')).toBe(true);
  });

  it('reads omitted counts and versions as zero and null', () => {
    expect(normalize(fixture.groups)[2]).toMatchObject({
      subtitle: '',
      eventCount: 0,
      usersAffected: 0,
      firstSeenVersion: null,
      lastSeenVersion: null,
      consoleUrl: null,
    });
  });

  it('does not guess at an unknown type or state', () => {
    const [issue] = normalize([
      {metrics: [{}], issue: {id: 'new', errorType: 'NEW', state: 'NEW'}},
    ]);
    expect(issue).toMatchObject({type: 'unknown', state: 'unknown'});
  });

  it('cleans the id and versions like any other text', () => {
    const [issue] = normalize([
      {
        metrics: [{}],
        issue: {
          id: 'ab\ncd',
          firstSeenVersion: '1.0\u001b[2J\nfatal',
          lastSeenVersion: '\u202e',
        },
      },
    ]);
    expect(issue).toMatchObject({
      issueId: 'ab cd',
      firstSeenVersion: '1.0 [2J fatal',
      lastSeenVersion: null,
    });
  });

  it.each([
    'https://example.com/issues/aaaa',
    'https://console.firebase.google.com.example.com/issues/aaaa',
    'http://console.firebase.google.com/issues/aaaa',
    'https://console.firebase.google.com/issues/aaaa\n\u001b[2J',
  ])('drops a console URL it does not trust: %j', uri => {
    const [issue] = normalize([{metrics: [{}], issue: {id: 'url', uri}}]);
    expect(issue.consoleUrl).toBeNull();
  });

  it('treats a report with no groups as no issues', () => {
    expect(
      run<Issue[]>(
        `console.log(JSON.stringify(lib.normalizeIssues(undefined, 'ios')));`,
      ),
    ).toEqual([]);
  });

  it.each([
    ['no issue', {metrics: [{}]}],
    ['no metrics', {issue: {id: 'aaaa'}}],
  ])('throws on a group with %s', (_, group) => {
    expect(() => normalize([group])).toThrow('Unexpected topIssues response');
  });
});

describe('sortIssues and formatIssues', () => {
  it('lists the issue with the most users first', () => {
    const text = run<string>(
      `
        const issues = lib.sortIssues(lib.normalizeIssues(input, 'android'));
        console.log(JSON.stringify(lib.formatIssues({
          window: {days: 7, startTime: '2026-01-01T00:00:00Z', endTime: '2026-01-08T00:00:00Z'},
          apps: [{platform: 'android', issueCount: issues.length}],
          issues,
        })));
      `,
      fixture.groups,
    );
    const lines = text.split('\n');
    expect(lines.slice(0, 2)).toEqual([
      'Crashlytics issues, last 7 days (2026-01-01 to 2026-01-08)',
      'android: 3',
    ]);
    expect(lines[3]).toBe(
      'non-fatal  android  users 9  events 40  muted  versions 1.3.0 to 1.3.0',
    );
    expect(text.indexOf('/aaaa')).toBeGreaterThan(text.indexOf('/bbbb'));
  });
});

describe('fetchIssueGroups', () => {
  it('asks for every state in the window and follows the page token', () => {
    const {groups, urls} = run<{groups: unknown[]; urls: string[]}>(`
      const urls = [];
      const pages = [{groups: [1, 2], nextPageToken: 'next'}, {groups: [3]}];
      const groups = await lib.fetchIssueGroups(
        async url => { urls.push(url); return pages[urls.length - 1]; },
        '1:123456789012:ios:0000000000000000',
        {startTime: '2026-01-01T00:00:00.000Z', endTime: '2026-01-08T00:00:00.000Z'},
      );
      console.log(JSON.stringify({groups, urls}));
    `);
    expect(groups).toEqual([1, 2, 3]);

    const [first, second] = urls.map(url => new URL(url));
    expect(first.pathname).toBe(
      '/v1alpha/projects/123456789012/apps/1:123456789012:ios:0000000000000000/reports/topIssues',
    );
    expect(first.searchParams.get('filter.interval.startTime')).toBe(
      '2026-01-01T00:00:00.000Z',
    );
    expect(first.searchParams.getAll('filter.issue.states')).toEqual([
      'OPEN',
      'CLOSED',
      'MUTED',
    ]);
    expect(first.searchParams.has('pageToken')).toBe(false);
    expect(second.searchParams.get('pageToken')).toBe('next');
  });
});

describe('client', () => {
  const URL_ASKED = 'https://example.test/reports';
  /** The error message `client` throws when `send` behaves as given. */
  const failure = (send: string) =>
    run<string>(`
      const get = lib.client('secret-token', ${send});
      const message = await get(${JSON.stringify(URL_ASKED)}).then(
        () => 'no error',
        error => error.message,
      );
      console.log(JSON.stringify(message));
    `);
  const respond = (status: number, body: string) =>
    `async () => new Response(${JSON.stringify(body)}, {status: ${status}})`;

  it.each([401, 403])('adds an auth hint to HTTP %d', status => {
    const message = failure(respond(status, 'denied'));
    expect(message).toContain(`GET ${URL_ASKED}\nHTTP ${status}: denied`);
    expect(message).toContain('firebasecrashlytics.googleapis.com');
    expect(message).toContain('`firebase` CLI login');
    expect(message).not.toContain('secret-token');
  });

  it('adds no hint to other statuses', () => {
    expect(failure(respond(500, 'broken'))).toBe(
      `GET ${URL_ASKED}\nHTTP 500: broken`,
    );
  });

  it('names the URL when the body is not JSON', () => {
    expect(failure(respond(200, '<html>'))).toBe(
      `GET ${URL_ASKED}\nHTTP 200: the body is not JSON: <html>`,
    );
  });

  it.each([
    [
      'the network fails',
      "new TypeError('fetch failed', {cause: new Error('getaddrinfo ENOTFOUND')})",
      'getaddrinfo ENOTFOUND',
    ],
    [
      'the request times out',
      "new DOMException('aborted due to timeout', 'TimeoutError')",
      'aborted due to timeout',
    ],
  ])('names the URL when %s', (_, thrown, reason) => {
    expect(failure(`async () => { throw ${thrown}; }`)).toBe(
      `GET ${URL_ASKED}\nRequest failed: ${reason}`,
    );
  });
});

describe('auth', () => {
  /**
   * Runs the command with only these variables. The empty PATH means that a
   * regression cannot reach a real `firebase` login from this test.
   */
  const issues = (env: Record<string, string>) =>
    spawnSync(process.execPath, [SCRIPT, 'issues'], {
      encoding: 'utf8',
      env: {...env, NODE_ENV: 'test', PATH: ''},
    });

  it.each(['', '  \n'])(
    'fails on an empty token instead of using the CLI login: %j',
    token => {
      const child = issues({CRASHLYTICS_ACCESS_TOKEN: token});
      expect(child.status).toBe(1);
      expect(child.stderr.trim()).toBe(
        'CRASHLYTICS_ACCESS_TOKEN is set but empty.',
      );
    },
  );

  it('does not use the CLI login under CI', () => {
    const child = issues({CI: 'true'});
    expect(child.status).toBe(1);
    expect(child.stderr).toContain('CI is set');
  });

  it('does not print a malformed token', () => {
    const child = issues({CRASHLYTICS_ACCESS_TOKEN: 'secret\ntoken'});
    expect(child.status).toBe(1);
    expect(child.stderr).not.toContain('secret');
  });

  it('uses a defined token, under CI too', () => {
    expect(
      run<string>(`
        console.log(JSON.stringify(await lib.accessToken(
          {CRASHLYTICS_ACCESS_TOKEN: 'abc.def\\n', CI: 'true'},
        )));
      `),
    ).toBe('abc.def');
  });
});

describe('command line', () => {
  it.each([['0'], ['91'], ['seven']])('rejects --days %s', days => {
    const child = spawnSync(
      process.execPath,
      [SCRIPT, 'issues', '--days', days],
      {
        encoding: 'utf8',
      },
    );
    expect(child.status).toBe(1);
    expect(child.stderr).toContain('--days takes a whole number');
  });
});
