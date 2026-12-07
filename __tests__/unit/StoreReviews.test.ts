/**
 * @jest-environment node
 */

/**
 * Guards `scripts/store-reviews.mjs`, which turns App Store Connect and Google
 * Play review payloads into the one record `asc.mjs reviews` and
 * `play.mjs reviews` emit. All review text here is invented.
 *
 * The script is an ESM `.mjs` outside the Jest transform, so its functions are
 * called in a child process rather than imported.
 */

import {execFileSync} from 'child_process';
import {join} from 'path';
import {pathToFileURL} from 'url';

const MODULE = pathToFileURL(
  join(__dirname, '..', '..', 'scripts', 'store-reviews.mjs'),
).href;

const RUNNER = `
import * as reviews from ${JSON.stringify(MODULE)};
let input = '';
for await (const chunk of process.stdin) input += chunk;
const {name, args} = JSON.parse(input);
process.stdout.write(JSON.stringify({result: reviews[name](...args)}));
`;

function call(name: string, ...args: unknown[]): unknown {
  const output = execFileSync(
    'node',
    ['--input-type=module', '--eval', RUNNER],
    {input: JSON.stringify({name, args}), encoding: 'utf8', stdio: 'pipe'},
  );
  return (JSON.parse(output) as {result: unknown}).result;
}

const ASC_REVIEW = {
  type: 'customerReviews',
  id: 'asc-1',
  attributes: {
    rating: 4,
    title: 'Handy little log',
    body: 'The calendar view is what I open most.',
    reviewerNickname: 'invented_reviewer',
    createdDate: '2026-03-04T22:30:00-07:00',
    territory: 'CZE',
  },
  relationships: {
    response: {data: {type: 'customerReviewResponses', id: 'reply-1'}},
  },
};

const ASC_INCLUDED = [
  {
    type: 'customerReviewResponses',
    id: 'reply-1',
    attributes: {
      responseBody: 'Thanks for trying it out.',
      lastModifiedDate: '2026-03-06T09:00:00Z',
      state: 'PUBLISHED',
    },
  },
];

// 2026-03-04T12:00:00Z
const NOON = 1772625600;

const PLAY_REVIEW = {
  reviewId: 'play-1',
  authorName: 'Invented Reviewer',
  comments: [
    {
      userComment: {
        text: 'Short title\tAdding a drink takes two taps. ',
        lastModified: {seconds: String(NOON), nanos: 5000000},
        starRating: 5,
        reviewerLanguage: 'cs_CZ',
        appVersionCode: 1001000008,
        appVersionName: '1.0.0-8',
      },
    },
    {
      developerComment: {
        text: 'Glad it helps.',
        lastModified: {seconds: String(NOON + 3600)},
      },
    },
  ],
};

const playReview = (userComment: Record<string, unknown>) => ({
  reviewId: 'play-2',
  comments: [{userComment: {starRating: 2, ...userComment}}],
});

describe('store review normalizers', () => {
  it('normalizes an App Store review with a developer response', () => {
    expect(call('normalizeAscReview', ASC_REVIEW, ASC_INCLUDED)).toStrictEqual({
      store: 'appstore',
      id: 'asc-1',
      rating: 4,
      title: 'Handy little log',
      body: 'The calendar view is what I open most.',
      language: null,
      territory: 'CZE',
      appVersion: null,
      createdAt: '2026-03-05T05:30:00.000Z',
      developerResponse: {
        body: 'Thanks for trying it out.',
        updatedAt: '2026-03-06T09:00:00.000Z',
      },
    });
  });

  it('leaves developerResponse null for an unanswered App Store review', () => {
    const unanswered = {...ASC_REVIEW, relationships: {response: {}}};

    expect(call('normalizeAscReview', unanswered, ASC_INCLUDED)).toMatchObject({
      developerResponse: null,
    });
  });

  it('normalizes a Play review and drops the author name', () => {
    expect(call('normalizePlayReview', PLAY_REVIEW)).toStrictEqual({
      store: 'play',
      id: 'play-1',
      rating: 5,
      title: 'Short title',
      body: 'Adding a drink takes two taps.',
      language: 'cs_CZ',
      territory: null,
      appVersion: '1.0.0-8',
      createdAt: '2026-03-04T12:00:00.000Z',
      developerResponse: {
        body: 'Glad it helps.',
        updatedAt: '2026-03-04T13:00:00.000Z',
      },
    });
  });

  it.each([
    ['a leading tab', '\tNo title here.'],
    ['no tab at all', 'No title here.'],
  ])('reads a Play review without a title (%s)', (_, text) => {
    expect(call('normalizePlayReview', playReview({text}))).toMatchObject({
      title: null,
      body: 'No title here.',
      appVersion: null,
      language: null,
      createdAt: null,
      developerResponse: null,
    });
  });

  it('falls back to the version code when Play gives no version name', () => {
    expect(
      call('normalizePlayReview', playReview({appVersionCode: 1001000008})),
    ).toMatchObject({appVersion: '1001000008', body: ''});
  });
});

describe('--since', () => {
  it('reads a bare date as midnight UTC', () => {
    expect(call('parseSince', '2026-03-04')).toBe(Date.UTC(2026, 2, 4));
  });

  it('honors the zone on a datetime', () => {
    expect(call('parseSince', '2026-03-04T10:00+01:00')).toBe(
      Date.UTC(2026, 2, 4, 9),
    );
  });

  it.each([
    'last week',
    '2026-13-45',
    '2026-02-31',
    '2026-02-29T12:00:00Z',
    '2026-03-04T10:00',
    '03/04/2026',
  ])('rejects %s', value => {
    expect(() => call('parseSince', value)).toThrow(
      '--since needs an ISO date',
    );
  });

  it('keeps a review written exactly at the boundary', () => {
    const record = {createdAt: '2026-03-04T00:00:00.000Z'};

    expect(call('isSince', record, Date.UTC(2026, 2, 4))).toBe(true);
    expect(call('isSince', record, Date.UTC(2026, 2, 5))).toBe(false);
  });
});

describe('an undated review', () => {
  it('is kept by --since rather than counted as older', () => {
    expect(call('isSince', {createdAt: null}, Date.UTC(2026, 2, 4))).toBe(true);
  });
});

describe('formatReviews', () => {
  it('stops review text from steering the terminal or faking entries', () => {
    const output = call('formatReviews', [
      {
        rating: 1,
        title: 'Clear\u001b[2J\u009b31m screen',
        body: 'first\n\n*****  fake entry\u202e\u2028end',
        territory: 'CZE',
        createdAt: '2026-03-04T00:00:00.000Z',
      },
    ]);

    expect(output).toBe(
      [
        '*....  2026-03-04  CZE',
        '  Clear [2J 31m screen',
        '  first ***** fake entry end',
        '',
        '1 review(s).',
      ].join('\n'),
    );
  });

  it('says so when there is nothing to show', () => {
    expect(call('formatReviews', [])).toBe('No reviews.');
  });
});
