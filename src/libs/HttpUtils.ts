import Onyx from 'react-native-onyx';
import type {ValueOf} from 'type-fest';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {RequestType} from '@src/types/onyx/Request';
import type Response from '@src/types/onyx/Response';
import Log from './Log';
import * as NetworkActions from './actions/Network';
import * as Session from './actions/Session';
import * as UpdateRequired from './actions/UpdateRequired';
import {SIDE_EFFECT_REQUEST_COMMANDS, WRITE_COMMANDS} from './API/types';
import {getKirokuRoute} from './API/kirokuRoutes';
import type {KirokuRoute} from './API/kirokuRoutes';
import * as ApiUtils from './ApiUtils';
import {getClientHeader} from './ClientFacts';
import {getEnvironment} from './Environment/Environment';
import type Environment from './Environment/getEnvironment/types';
import HttpsError from './Errors/HttpsError';
import type {HttpsErrorData} from './Errors/HttpsError';
import {getFirebaseAuth} from './Firebase/FirebaseApp';
import * as NetworkStore from './Network/NetworkStore';

let shouldForceOffline = false;

Onyx.connect({
  key: ONYXKEYS.NETWORK,
  callback: network => {
    if (!network) {
      return;
    }
    shouldForceOffline = !!network.shouldForceOffline;
  },
});

// Kept here so that no request waits for it: on Android it takes a request to
// GitHub, and until that's answered the requests go without `X-Kiroku-Client`.
let environment: Environment | undefined;
getEnvironment().then(name => {
  environment = name;
});

// We use the AbortController API to terminate pending request in `cancelPendingRequests`.
// All requests of one login share its signal: once aborted, that login has ended.
let cancellationController = new AbortController();

// The requests that can be stopped on their own (`cancelRequests`), by command.
// A nearby ping still on its way at sign-out must not land after the request
// that deletes the user's square.
const commandControllers = new Map<string, AbortController>([
  [SIDE_EFFECT_REQUEST_COMMANDS.SEND_NEARBY_PING, new AbortController()],
]);

/** Requests that only bring the store up to date. */
const CATCH_UP_COMMANDS: ReadonlySet<string> = new Set([
  WRITE_COMMANDS.OPEN_APP,
  SIDE_EFFECT_REQUEST_COMMANDS.RECONNECT_APP,
  SIDE_EFFECT_REQUEST_COMMANDS.GET_MISSING_ONYX_MESSAGES,
]);

/** Whether a sign-out aborts the request: reads and catch-ups. */
function isAbortable(command: string, data: Record<string, unknown>): boolean {
  return (
    data.apiRequestType === CONST.API_REQUEST_TYPE.READ ||
    CATCH_UP_COMMANDS.has(command)
  );
}

/**
 * Whether the app lets go of the request at a sign-out, as if it was cancelled:
 * what is abortable, and queued writes. A write that is on its way still
 * reaches the server, since it may be a drink the user just logged, but nobody
 * hears the answer.
 *
 * Any other request has a caller waiting for the outcome, which would take that
 * for a failure: delete the account it was setting up, tell the user their photo
 * didn't upload. Those run on, and only what the server sends for the store is
 * dropped (see `kirokuXhr`), not the request's own success data. Account
 * deletion, sign-out's own calls and the public routes are among them.
 */
function endsWithLogin(
  command: string,
  data: Record<string, unknown>,
): boolean {
  return !!data.canCancel || isAbortable(command, data);
}

/**
 * `promise`, or a rejection as cancelled the moment the user signs out. What
 * the promise comes to after that is ignored, a rejection included.
 */
function untilSignOut<T>(
  promise: Promise<T>,
  login: AbortSignal = cancellationController.signal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const letGo = () => {
      const error = new Error('The user signed out');
      error.name = CONST.ERROR.REQUEST_CANCELLED;
      reject(error);
    };
    login.addEventListener('abort', letGo);
    promise
      .then(resolve, reject)
      .finally(() => login.removeEventListener('abort', letGo));
  });
}

// A 401 from kiroku-api means the caller's Firebase ID token was
// revoked/disabled/invalid — NOT merely expired (that is `jsonCode` 407, which
// the Reauthentication middleware refreshes and replays). A token refresh cannot
// recover a revoked token, so the only correct response is to sign the user out
// and let the app fall back to the login screen.
//
// `Session.signOut` flips Firebase auth state, on which `SignOutCleanup` runs
// `cleanupSession()` (it clears the persisted-request queue, the lastUpdateID
// baseline, and cached user data). It's the exact path the in-app "Sign out"
// button uses, so we never hand-roll a new one.
//
// A burst of in-flight requests (e.g. the SequentialQueue replay) can each see a
// 401 at once; this flag collapses the burst into a single sign-out. It re-arms
// once the sign-out settles, so a later session whose token is revoked is handled
// again. A 401 only arrives on an actual server response, so this never fires
// while offline.
let isHandlingRevokedToken = false;

function handleRevokedToken() {
  if (isHandlingRevokedToken) {
    return;
  }
  isHandlingRevokedToken = true;
  Log.warn(
    '[HttpUtils] kiroku-api returned 401 (revoked/invalid token); signing out',
  );
  Session.signOut(getFirebaseAuth()).finally(() => {
    isHandlingRevokedToken = false;
  });
}

/**
 * The commands whose responses refresh the server-time offset: the bootstrap
 * requests, which every cold start and reconnect makes. Refreshing on every
 * request would churn the NETWORK key for nothing.
 */
const addSkewList: string[] = [
  SIDE_EFFECT_REQUEST_COMMANDS.RECONNECT_APP,
  WRITE_COMMANDS.OPEN_APP,
];

/** The standard `Date` header is truncated to the second; center it. */
const DATE_HEADER_HALF_SECOND_MS = 500;

/**
 * The server's clock (epoch ms) from a response: kiroku-api's millisecond
 * `X-Server-Time`, else the whole-second `Date` header. `undefined` when the
 * response carries neither (on the web, `Date` isn't readable cross-origin).
 */
function getServerTimeFromHeaders(
  headers: Pick<Headers, 'get'>,
): number | undefined {
  const precise = Number(headers.get(CONST.NETWORK.SERVER_TIME_HEADER));
  if (Number.isFinite(precise) && precise > 0) {
    return precise;
  }
  const date = headers.get('Date');
  const parsed = date ? new Date(date).valueOf() : NaN;
  return Number.isNaN(parsed) ? undefined : parsed + DATE_HEADER_HALF_SECOND_MS;
}

/**
 * The offset to add to this device's clock to get the server's. The server
 * read its clock somewhere during the round trip; the midpoint is the best
 * estimate of when. (Upstream added half the round trip to the start instead
 * of subtracting it, which overestimated the skew by a full round trip.)
 */
function computeTimeSkew(
  serverTime: number,
  requestStart: number,
  responseEnd: number,
): number {
  return Math.round(serverTime - (requestStart + responseEnd) / 2);
}

/**
 * The JSON body of a refused request, which says more than its status does: a
 * session op's refusal carries a `code` and that code's details. `undefined`
 * when there is no body to read or it isn't an object, which never gets in the
 * way of reporting the refusal itself.
 */
async function readFailureBody(
  response: globalThis.Response,
): Promise<HttpsErrorData | undefined> {
  try {
    const body: unknown = await response.json();
    return typeof body === 'object' && body !== null && !Array.isArray(body)
      ? (body as HttpsErrorData)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Send an HTTP request, and attempt to resolve the json response.
 * If there is a network error, we'll set the application offline.
 *
 * `login` is the signal of the login the request belongs to. It may have ended
 * by the time the answer comes.
 */
function processHTTPRequest(
  url: string,
  method: RequestType = 'get',
  body: FormData | string | null = null,
  signal?: AbortSignal,
  headers?: Record<string, string>,
  command?: string,
  login?: AbortSignal,
): Promise<Response> {
  const startTime = Date.now();
  return fetch(url, {
    // We hook requests to the same Controller signal, so we can cancel them all at once
    signal,
    method,
    body,
    headers,
  })
    .then(response => {
      // Keep the server-time offset fresh (see `DateUtils.getServerTime`).
      if (command && addSkewList.includes(command) && response.headers) {
        const serverTime = getServerTimeFromHeaders(response.headers);
        if (serverTime !== undefined) {
          NetworkActions.setTimeSkew(
            computeTimeSkew(serverTime, startTime, Date.now()),
          );
        }
      }
      return response;
    })
    .then(response => {
      // Test mode where all requests will succeed in the server, but fail to return a response
      if (shouldForceOffline) {
        throw new HttpsError({
          message: CONST.ERROR.FAILED_TO_FETCH,
        });
      }

      if (!response.ok) {
        // The server is down or hit an internal error, or something temporary like a Bad Gateway, or an unknown error occurred
        const serviceInterruptedStatuses: Array<
          ValueOf<typeof CONST.HTTP_STATUS>
        > = [
          CONST.HTTP_STATUS.INTERNAL_SERVER_ERROR,
          CONST.HTTP_STATUS.BAD_GATEWAY,
          CONST.HTTP_STATUS.GATEWAY_TIMEOUT,
          CONST.HTTP_STATUS.UNKNOWN_ERROR,
        ];
        if (
          serviceInterruptedStatuses.indexOf(
            response.status as ValueOf<typeof CONST.HTTP_STATUS>,
          ) > -1
        ) {
          throw new HttpsError({
            message: CONST.ERROR.KIROKU_SERVICE_INTERRUPTED,
            status: response.status.toString(),
            title: 'Issue connecting to Kiroku site',
          });
        }
        if (response.status === CONST.HTTP_STATUS.TOO_MANY_REQUESTS) {
          throw new HttpsError({
            message: CONST.ERROR.THROTTLED,
            status: response.status.toString(),
            title: 'API request throttled',
          });
        }

        // A 401 on a request that carried a `Bearer` token is a revoked/invalid
        // Firebase ID token: force a clean sign-out. We still fall through to the
        // generic throw below so the failing request rolls back its optimistic
        // data like any other failure. The `Bearer` guard scopes this to
        // authenticated kiroku-api calls and ignores any unrelated legacy 401.
        // After a sign-out it would end the next user's login.
        if (
          !login?.aborted &&
          response.status === CONST.HTTP_STATUS.UNAUTHORIZED &&
          headers?.Authorization
        ) {
          handleRevokedToken();
        }

        return readFailureBody(response).then((data): never => {
          throw new HttpsError({
            message: response.statusText,
            status: response.status.toString(),
            data,
          });
        });
      }

      NetworkStore.reportSuccessfulResponse();
      return response.json() as Promise<Response>;
    })
    .then(response => {
      if (
        response.jsonCode === CONST.JSON_CODE.BAD_REQUEST &&
        response.message === CONST.ERROR_TITLE.DUPLICATE_RECORD
      ) {
        throw new HttpsError({
          message: CONST.ERROR.DUPLICATE_RECORD,
          status: CONST.JSON_CODE.BAD_REQUEST.toString(),
          title: CONST.ERROR_TITLE.DUPLICATE_RECORD,
        });
      }

      // The server reported a socket error
      if (
        response.jsonCode === CONST.JSON_CODE.EXP_ERROR &&
        response.title === CONST.ERROR_TITLE.SOCKET &&
        response.type === CONST.ERROR_TYPE.SOCKET
      ) {
        throw new HttpsError({
          message: CONST.ERROR.KIROKU_SERVICE_INTERRUPTED,
          status: CONST.JSON_CODE.EXP_ERROR.toString(),
          title: CONST.ERROR_TITLE.SOCKET,
        });
      }

      if (response.jsonCode === CONST.JSON_CODE.UPDATE_REQUIRED) {
        // Trigger a modal and disable the app as the user needs to upgrade to the latest minimum version to continue
        UpdateRequired.alertUser();
      }
      return response as Promise<Response>;
    });
}

// Request-data fields internal to the legacy Expensify transport that must not
// be forwarded in a kiroku-api JSON body (command params + pusherSocketID stay).
const KIROKU_OMITTED_BODY_FIELDS = new Set<string>([
  'authToken',
  'platform',
  'api_setCookie',
  'email',
  'isFromDevEnv',
  'appversion',
  'clientUpdateID',
  'apiRequestType',
  'shouldRetry',
  'canCancel',
  // Travels as the `Idempotency-Key` header (see kirokuXhr).
  'idempotencyKey',
]);

function buildKirokuBody(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  Object.keys(data).forEach(key => {
    if (
      KIROKU_OMITTED_BODY_FIELDS.has(key) ||
      typeof data[key] === 'undefined'
    ) {
      return;
    }
    body[key] = data[key];
  });
  return body;
}

/**
 * Resolve the caller's Firebase ID token for the `Bearer` header, bounded by a
 * timeout. `getIdToken()` returns the cached token instantly while it is valid,
 * but at/near expiry it triggers a network refresh that has no built-in timeout
 * — so it can stall indefinitely across a connectivity transition. Awaiting it
 * unbounded freezes EVERY kiroku-api request for as long as the refresh is stuck
 * (observed ~3 minutes, until the network recovered), surfacing as "hung" reads.
 * We race the token fetch against `ID_TOKEN_TIMEOUT_MS` and, on timeout, throw
 * the standard retryable `FAILED_TO_FETCH` network error so the request fails
 * fast (and is retried once connectivity/refresh settles) instead of blocking.
 *
 * Returns `undefined` only when there is no signed-in user, matching the old
 * `currentUser?.getIdToken()` behaviour the caller already guards against.
 */
function getFirebaseIdToken(): Promise<string | undefined> {
  const currentUser = getFirebaseAuth().currentUser;
  if (!currentUser) {
    return Promise.resolve(undefined);
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(() => {
      reject(
        new HttpsError({
          message: CONST.ERROR.FAILED_TO_FETCH,
          title: 'Firebase ID token refresh timed out',
        }),
      );
    }, CONST.NETWORK.ID_TOKEN_TIMEOUT_MS);
  });

  return Promise.race([currentUser.getIdToken(), timeout]).finally(() => {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
  });
}

/**
 * Send a request to the kiroku-api REST surface: resolve `{method, path}` from
 * the route map, attach the caller's Firebase ID token as a Bearer header
 * (required unless the route is `requiresAuth: false`), and send a JSON body
 * (non-GET) or a query string (GET). Returns the same `{jsonCode, onyxData}`
 * envelope the legacy path returns.
 */
async function kirokuXhr(
  command: string,
  data: Record<string, unknown>,
  route: KirokuRoute,
  login: AbortSignal,
): Promise<Response> {
  const requiresAuth = route.requiresAuth !== false;
  // Taken before the wait for the token, or cancelling during it would miss.
  const commandSignal = commandControllers.get(command)?.signal;
  const token = await getFirebaseIdToken();
  // Signed out during the wait. A read is not sent any more. Everything else
  // is, a write above all: the token is that of the user it was made for, who
  // was read before the wait.
  if (login.aborted && isAbortable(command, data)) {
    throw new Error('Not sent, the user signed out');
  }
  if (!token && requiresAuth) {
    throw new HttpsError({
      message: CONST.ERROR.FAILED_TO_FETCH,
      title: 'Not authenticated',
    });
  }

  // Public routes (`requiresAuth: false`) still get a Bearer header when a user
  // happens to be signed in, but do not require one.
  const headers: Record<string, string> = getClientHeader(environment);
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  let url = `${ApiUtils.getKirokuApiRoot()}${route.toPath?.(data) ?? route.path}`;
  let body: string | null = null;

  if (route.method === 'get') {
    const query = route.toQuery?.(data) ?? {};
    const queryString = Object.entries(query)
      .map(
        ([key, value]) =>
          `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
      )
      .join('&');
    if (queryString) {
      url += `?${queryString}`;
    }
  } else {
    headers['Content-Type'] = 'application/json';
    // Writes carry the key minted in `API.write`. Requests queued by an older
    // build have none and go out without the header, which the server treats
    // exactly as before keys existed. GET routes are reads, so they never
    // send one.
    if (typeof data.idempotencyKey === 'string') {
      headers[CONST.NETWORK.IDEMPOTENCY_KEY_HEADER] = data.idempotencyKey;
    }
    body = JSON.stringify(buildKirokuBody(data));
  }

  const response = await processHTTPRequest(
    url,
    route.method,
    body,
    commandSignal ?? (isAbortable(command, data) ? login : undefined),
    headers,
    command,
    login,
  );
  if (!login.aborted) {
    return response;
  }

  // The user has signed out since. An expired token must not be refreshed and
  // the request replayed (`Reauthentication`): that would be with the token of
  // whoever is signed in by now.
  if (response.jsonCode === CONST.JSON_CODE.NOT_AUTHENTICATED) {
    throw new HttpsError({
      message: CONST.ERROR.FAILED_TO_FETCH,
      title: 'Not authenticated',
    });
  }
  // And nothing of theirs may reach the store.
  const {onyxData, lastUpdateID, previousUpdateID, ...answer} = response;
  return answer;
}

function xhr(
  command: string,
  data: Record<string, unknown>,
): Promise<Response> {
  // Every command routes to kiroku-api's per-route REST surface with Bearer
  // auth. KIROKU_ROUTES is typed exhaustively, so a miss here means an
  // undeclared command, e.g. a request persisted by an older build. Reject with
  // the 404 the retired legacy endpoint returned: SequentialQueue drops a
  // non-retryable 4xx at once, while a status-less
  // error would stay queued and stall every write behind it.
  const kirokuRoute = getKirokuRoute(command);
  if (!kirokuRoute) {
    return Promise.reject(
      new HttpsError({
        message: `No kiroku-api route for command "${command}"`,
        status: String(CONST.HTTP_STATUS.NOT_FOUND),
      }),
    );
  }
  const login = cancellationController.signal;
  const response = kirokuXhr(command, data, kirokuRoute, login);
  return endsWithLogin(command, data)
    ? untilSignOut(response, login)
    : response;
}

/** Ends the login's requests. Only for a sign-out: see `endsWithLogin`. */
function cancelPendingRequests() {
  cancellationController.abort();

  // We create a new instance because once `abort()` is called any future requests using the same controller would
  // automatically get rejected: https://dom.spec.whatwg.org/#abortcontroller-api-integration
  cancellationController = new AbortController();
}

/** Stop the requests of one command. Only the ones in `commandControllers`. */
function cancelRequests(command: string) {
  const controller = commandControllers.get(command);
  if (!controller) {
    return;
  }
  controller.abort();
  commandControllers.set(command, new AbortController());
}

export default {
  xhr,
  cancelPendingRequests,
  cancelRequests,
  untilSignOut,
};

export {buildKirokuBody};
