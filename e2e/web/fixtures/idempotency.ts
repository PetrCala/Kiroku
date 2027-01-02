import type {APIResponse, Page, Request, Response} from '@playwright/test';

/**
 * Helpers for the idempotency-key specs: observe the `Idempotency-Key` header on
 * the app's kiroku-api traffic, see how the server answered each attempt, and
 * read the session back from the server.
 *
 * Header names are lowercase because Playwright normalizes them that way.
 */
const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
const REPLAYED_HEADER = 'idempotent-replayed';
const SESSION_UPDATE_PATH = '/v1/sessions/update';

/** The key shape kiroku-api accepts (`IDEMPOTENCY_KEY_PATTERN` there). */
export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

/** One request the app sent to kiroku-api. */
export type ApiCall = {
  method: string;
  path: string;
  key: string | undefined;
  body: string | null;
};

/** How kiroku-api answered one attempt of a write. */
export type ServerAnswer = {
  /** When the attempt was sent (epoch ms), to explain timing-dependent runs. */
  sentAt: number;
  key: string | undefined;
  status: number;
  replayed: boolean;
  retryAfter: string | undefined;
  body: string;
};

/** Where the app's kiroku-api lives and the credentials it sends there. */
export type ApiAccess = {
  root: string;
  authorization: string;
  uid: string;
};

type SessionBody = {
  sessionId?: string;
  session?: {
    ongoing?: boolean;
    start_time?: number;
    entries?: Record<string, unknown>;
  };
};

function apiPath(url: string): string {
  const {pathname} = new URL(url);
  return pathname.slice(pathname.indexOf('/v1/'));
}

// Firebase Auth's REST API (`identitytoolkit.googleapis.com/v1/...`) also uses
// a `/v1/` prefix, so rule it out by host.
function isKirokuApi(request: Request): boolean {
  const url = new URL(request.url());
  return (
    url.pathname.includes('/v1/') && !url.hostname.endsWith('googleapis.com')
  );
}

/** Record every kiroku-api request the page sends from now on. */
export function recordApiCalls(page: Page): ApiCall[] {
  const calls: ApiCall[] = [];
  page.on('request', request => {
    if (!isKirokuApi(request) || request.method() === 'OPTIONS') {
      return;
    }
    calls.push({
      method: request.method(),
      path: apiPath(request.url()),
      key: request.headers()[IDEMPOTENCY_KEY_HEADER],
      body: request.postData(),
    });
  });
  return calls;
}

/**
 * The request finalizing (saving) `sessionId`: a `sessions/update` whose
 * session is no longer ongoing. The live-session persists before it carry
 * `ongoing: true`, so they are left alone.
 */
export function isFinalizeOf(request: Request, sessionId: string): boolean {
  if (
    request.method() !== 'POST' ||
    !request.url().includes(SESSION_UPDATE_PATH)
  ) {
    return false;
  }
  const body = request.postDataJSON() as SessionBody | null;
  return body?.sessionId === sessionId && body.session?.ongoing !== true;
}

/** Parse the session payload a finalize request carries. */
export function finalizeBody(request: Request): Required<SessionBody> {
  return request.postDataJSON() as Required<SessionBody>;
}

export async function toServerAnswer(
  request: Request,
  response: Response | APIResponse,
  sentAt: number,
): Promise<ServerAnswer> {
  const headers = response.headers();
  return {
    sentAt,
    key: request.headers()[IDEMPOTENCY_KEY_HEADER],
    status: response.status(),
    replayed: headers[REPLAYED_HEADER] === 'true',
    retryAfter: headers['retry-after'],
    body: await response.text(),
  };
}

/**
 * Record the server's answer to every finalize of `sessionId` that reaches the
 * app. An attempt whose response a spec aborts never shows up here; specs keep
 * that answer themselves from `route.fetch()`.
 */
export function recordFinalizeAnswers(
  page: Page,
  sessionId: string,
): ServerAnswer[] {
  const answers: ServerAnswer[] = [];
  page.on('response', response => {
    if (!isFinalizeOf(response.request(), sessionId)) {
      return;
    }
    const request = response.request();
    toServerAnswer(request, response, request.timing().startTime)
      .then(answer => answers.push(answer))
      .catch(() => {});
  });
  return answers;
}

/** The Firebase uid from the `sub` claim of a `Bearer` ID token. */
function uidFromAuthorization(authorization: string): string {
  const payload = authorization.replace(/^Bearer /, '').split('.')[1] ?? '';
  const claims = JSON.parse(
    Buffer.from(payload, 'base64url').toString('utf8'),
  ) as {sub?: string};
  if (!claims.sub) {
    throw new Error('The ID token has no sub claim');
  }
  return claims.sub;
}

/**
 * The access details an authenticated kiroku-api request gives away. With
 * `onlyRoot`, only a request to that API root counts.
 */
function toApiAccess(
  request: Request,
  onlyRoot?: string,
): ApiAccess | undefined {
  const {authorization} = request.headers();
  if (!isKirokuApi(request) || !authorization) {
    return undefined;
  }
  const url = request.url();
  const root = url.slice(0, url.indexOf('/v1/'));
  if (onlyRoot !== undefined && root !== onlyRoot) {
    return undefined;
  }
  return {
    root,
    authorization,
    uid: uidFromAuthorization(authorization),
  };
}

/**
 * Resolve on the first authenticated kiroku-api request the page sends and
 * return its API root and credentials, so a spec can talk to the same server
 * as the app. Call it before the navigation that triggers the request.
 */
export async function captureApiAccess(page: Page): Promise<ApiAccess> {
  const request = await page.waitForRequest(
    candidate => isKirokuApi(candidate) && !!candidate.headers().authorization,
  );
  return toApiAccess(request) as ApiAccess;
}

/**
 * `captureApiAccess` for a caller that can't wait: follow the page's requests
 * and hand back the latest access details, or `undefined` while the app has
 * sent no authenticated request. Call it before the first navigation.
 */
export function trackApiAccess(page: Page): () => ApiAccess | undefined {
  let access: ApiAccess | undefined;
  page.on('request', request => {
    // The first API the app talks to is the one; later requests renew its token.
    access = toApiAccess(request, access?.root) ?? access;
  });
  return () => access;
}

/**
 * Run a request that carries the app's token. When one gets no answer,
 * Playwright's error quotes its headers, the token included, and the reporter
 * prints that into the CI log. So none of the original error is passed on.
 */
export async function sendAuthorized(
  send: () => Promise<APIResponse>,
): Promise<APIResponse> {
  try {
    return await send();
  } catch {
    throw new Error('An authorized kiroku-api request got no answer');
  }
}

/**
 * Whether the server behind `api` handles idempotency keys (kiroku-api #145).
 * A malformed key is rejected by the middleware before the handler runs; an
 * older server skips the header and fails the empty payload instead. Neither
 * answer writes anything.
 */
export async function serverHandlesIdempotencyKeys(
  page: Page,
  api: ApiAccess,
): Promise<boolean> {
  const response = await sendAuthorized(() =>
    page.request.post(`${api.root}/v1/sessions/delete`, {
      headers: {
        authorization: api.authorization,
        [IDEMPOTENCY_KEY_HEADER]: 'not a key',
      },
      data: {},
    }),
  );
  const body = (await response.json().catch(() => ({}))) as {
    message?: string;
  };
  return (
    response.status() === 400 && body.message === 'Invalid idempotency key'
  );
}

/**
 * The user's sessions the server holds that started at `startTime`, read
 * straight from kiroku-api rather than from the app's local cache.
 */
export async function readSessionsStartingAt(
  page: Page,
  api: ApiAccess,
  startTime: number,
): Promise<
  Record<string, {start_time?: number; entries?: Record<string, unknown>}>
> {
  const response = await sendAuthorized(() =>
    page.request.get(
      `${api.root}/v1/users/${api.uid}/sessions?from=${startTime}`,
      {headers: {authorization: api.authorization}},
    ),
  );
  if (!response.ok()) {
    throw new Error(`Reading sessions failed: ${response.status()}`);
  }
  const {onyxData} = (await response.json()) as {
    onyxData: Array<{value?: Record<string, Record<string, never>>}>;
  };
  const sessions = onyxData.at(0)?.value?.[api.uid] ?? {};
  return Object.fromEntries(
    Object.entries(sessions).filter(
      ([, session]) =>
        (session as {start_time?: number}).start_time === startTime,
    ),
  );
}

/**
 * Send a session write straight to kiroku-api, with `key` as its
 * `Idempotency-Key` when given, and report how the server answered.
 */
export async function postSessionWrite(
  page: Page,
  api: ApiAccess,
  endpoint: 'update' | 'delete',
  data: Record<string, unknown>,
  key?: string,
  timeout?: number,
): Promise<ServerAnswer> {
  const sentAt = Date.now();
  const response = await sendAuthorized(() =>
    page.request.post(`${api.root}/v1/sessions/${endpoint}`, {
      headers: {
        authorization: api.authorization,
        ...(key === undefined ? {} : {[IDEMPOTENCY_KEY_HEADER]: key}),
      },
      data,
      timeout,
    }),
  );
  const headers = response.headers();
  return {
    sentAt,
    key,
    status: response.status(),
    replayed: headers[REPLAYED_HEADER] === 'true',
    retryAfter: headers['retry-after'],
    body: await response.text(),
  };
}

// A cleanup delete's budget, well inside a test's timeout: three attempts of
// 5 s at most, with 1 s and 2 s between them.
const DELETE_ATTEMPTS = 3;
const DELETE_TIMEOUT_MS = 5_000;
const DELETE_RETRY_WAIT_MS = 1_000;

/**
 * Delete a session straight through the API, for a test's cleanup. Deleting a
 * session that is already gone is a no-op on the server, so a delete that got
 * no answer, a 429 or a 5xx is sent again. Throws when it still fails, or the
 * server refuses, so a session left behind on the test account doesn't go
 * unnoticed.
 */
export async function deleteSessionViaApi(
  page: Page,
  api: ApiAccess,
  sessionId: string,
): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    // `undefined` is a request that got no answer.
    const answer = await postSessionWrite(
      page,
      api,
      'delete',
      {sessionId, sessionIsLive: true},
      undefined,
      DELETE_TIMEOUT_MS,
    ).catch(() => undefined);
    if (answer?.status === 200) {
      return;
    }
    const isTransient =
      !answer || answer.status === 429 || answer.status >= 500;
    if (!isTransient || attempt === DELETE_ATTEMPTS) {
      throw new Error(
        `Deleting session ${sessionId} failed on attempt ${attempt}: ${answer ? `${answer.status} ${answer.body}` : 'no answer'}`,
      );
    }
    await page.waitForTimeout(attempt * DELETE_RETRY_WAIT_MS);
  }
}
