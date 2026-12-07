/**
 * The shared half of `asc.mjs reviews` and `play.mjs reviews`: both stores'
 * payloads become one record, so a consumer can read either without caring
 * which it came from.
 *
 *   {
 *     store: 'appstore' | 'play',
 *     id: string,
 *     rating: number,                    // 1 to 5
 *     title: string | null,
 *     body: string,
 *     language: string | null,           // Play only (reviewer's language)
 *     territory: string | null,          // App Store only (alpha-3 code)
 *     appVersion: string | null,         // Play only
 *     createdAt: string | null,          // ISO 8601, UTC
 *     developerResponse: {body: string, updatedAt: string | null} | null,
 *   }
 *
 * Every key is always present. Reviewer names are dropped on purpose.
 *
 * Titles and bodies are written by strangers. They are only ever treated as
 * data: never build a command, a path or code out of them.
 */

// A bare date, or a datetime that names its zone: without one it would be read
// in whatever timezone the machine happens to be in.
const ISO_DATE =
  /^(\d{4}-\d{2}-\d{2})(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2}))?$/;

const toIso = value => {
  const date = new Date(value ?? NaN);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

// Play timestamps are {seconds: "<int64 as string>", nanos}.
const playTime = stamp =>
  stamp?.seconds ? toIso(Number(stamp.seconds) * 1000) : null;

const text = value => (typeof value === 'string' ? value.trim() : '');

/**
 * One entry of `GET /v1/apps/{id}/customerReviews?include=response`.
 * `included` is that page's `included` array, where the developer's replies are.
 */
function normalizeAscReview(review, included = []) {
  const a = review.attributes ?? {};
  const responseId = review.relationships?.response?.data?.id;
  const response = included.find(
    i => i.type === 'customerReviewResponses' && i.id === responseId,
  )?.attributes;
  return {
    store: 'appstore',
    id: review.id,
    rating: a.rating,
    title: text(a.title) || null,
    body: text(a.body),
    language: null,
    territory: a.territory ?? null,
    appVersion: null,
    createdAt: toIso(a.createdDate),
    developerResponse: response
      ? {
          body: text(response.responseBody),
          updatedAt: toIso(response.lastModifiedDate),
        }
      : null,
  };
}

/**
 * One entry of the Android Publisher `reviews.list` response. Play has no
 * creation date, so `createdAt` is when the reviewer last wrote or edited it.
 * A title, when there is one, arrives in the same string as the body,
 * separated by a tab.
 */
function normalizePlayReview(review) {
  const comments = review.comments ?? [];
  const user = comments.find(c => c.userComment)?.userComment ?? {};
  const developer = comments.find(c => c.developerComment)?.developerComment;
  const raw = user.text ?? '';
  const tab = raw.indexOf('\t');
  return {
    store: 'play',
    id: review.reviewId,
    rating: user.starRating,
    title: text(raw.slice(0, Math.max(tab, 0))) || null,
    body: text(raw.slice(tab + 1)),
    language: user.reviewerLanguage ?? null,
    territory: null,
    appVersion:
      user.appVersionName ??
      (user.appVersionCode ? String(user.appVersionCode) : null),
    createdAt: playTime(user.lastModified),
    developerResponse: developer
      ? {
          body: text(developer.text),
          updatedAt: playTime(developer.lastModified),
        }
      : null,
  };
}

/** The `--since` value as epoch milliseconds, or null when it was not passed. */
function parseSince(value) {
  if (value === undefined) return null;
  const day = ISO_DATE.exec(value)?.[1];
  // Date rolls 2026-02-31 over into March, so the day has to survive a round trip.
  const ms = day && toIso(day)?.startsWith(day) ? Date.parse(value) : NaN;
  if (Number.isNaN(ms))
    throw new Error(
      `--since needs an ISO date (2026-01-31) or a datetime with a zone (2026-01-31T12:00:00Z), got: ${value === true ? 'nothing' : value}`,
    );
  return ms;
}

// An undated review is kept: it can't be shown to be older, and dropping it
// would hide it for good.
const isSince = (record, since) =>
  since === null ||
  record.createdAt === null ||
  Date.parse(record.createdAt) >= since;

const newestFirst = (a, b) =>
  (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);

// A review must not be able to move the cursor, recolor the terminal, reorder
// text or fake the next list entry, so control and bidi characters and line
// breaks all become spaces.
const printable = value =>
  String(value)
    .replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const clip = (value, max = 200) => {
  const chars = [...printable(value)];
  return chars.length > max
    ? `${chars.slice(0, max - 3).join('')}...`
    : chars.join('');
};

/** The default, human-readable list. */
function formatReviews(records) {
  if (!records.length) return 'No reviews.';
  const entries = records.map(r => {
    const stars = '*'.repeat(r.rating).padEnd(5, '.');
    const meta = [
      r.createdAt?.slice(0, 10),
      r.territory ?? r.language,
      r.appVersion,
      r.developerResponse ? 'answered' : null,
    ]
      .filter(Boolean)
      .map(printable)
      .join('  ');
    return [
      `${stars}  ${meta}`,
      r.title ? `  ${clip(r.title)}` : null,
      r.body ? `  ${clip(r.body)}` : null,
    ]
      .filter(Boolean)
      .join('\n');
  });
  return `${entries.join('\n\n')}\n\n${records.length} review(s).`;
}

export {
  normalizeAscReview,
  normalizePlayReview,
  parseSince,
  isSince,
  newestFirst,
  formatReviews,
};
