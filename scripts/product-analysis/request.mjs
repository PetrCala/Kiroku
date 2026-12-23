/**
 * The only part of the product analysis that talks to the network, and it can
 * only read: `request()` refuses everything that isn't on the short list below
 * before anything is sent. __tests__/unit/ProductAnalysisPrivacy.test.ts proves
 * the refusals.
 */
import {execFileSync} from 'node:child_process';

const ENVIRONMENTS = {
  prod: {
    project: 'alcohol-tracker-db',
    database:
      'alcohol-tracker-db-default-rtdb.europe-west1.firebasedatabase.app',
  },
  dev: {
    project: 'dev-alcohol-tracker-db',
    database:
      'dev-alcohol-tracker-db-default-rtdb.europe-west1.firebasedatabase.app',
  },
};
/** Every database path this tool can read. */
const NODES = [
  'users',
  'user_drinking_sessions',
  'user_status',
  'user_update_log',
  'config/experiments',
  'config/feature_flags',
];
const ACCOUNTS_HOST = 'identitytoolkit.googleapis.com';
/**
 * Named fields only, so that a password hash never leaves Google. Of the sign-in
 * providers only which ones, not the profile they hold.
 */
const ACCOUNT_FIELDS =
  'nextPageToken,users(localId,createdAt,email,displayName,providerUserInfo/providerId)';
const ACCOUNT_PARAMS = ['fields', 'maxResults', 'nextPageToken'];
const LOGS_URL = 'https://logging.googleapis.com/v2/entries:list';
const EVENTS_BUCKET = 'product-events';
/** Where kiroku-api's infra/modules/product-events makes it, in both projects. */
const EVENTS_LOCATION = 'europe-west1';

const TIMEOUT_MS = 180000;
const PAGE_SIZE = 1000;
const MAX_PAGES = 1000;
const MAX_WAITS = 6;
const WAIT_MS = 15000;
const AUTH_HINT =
  'Hint: run `gcloud auth login` with an account that may read the project.';

/** One bounded line, so that a server's text can't forge output. */
function cleanText(value, max = 300) {
  const text = String(value ?? '')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

/**
 * Throws unless this is one of the reads the tool needs, and returns the
 * address to call. Hosts, paths and parameters are compared whole.
 */
function assertReadOnly(method, url, body) {
  const refuse = why =>
    new Error(`Refused: ${why}. This tool can only read from a fixed list.`);
  if (method === 'POST') {
    // The one search Cloud Logging offers is a POST. It changes nothing.
    if (url !== LOGS_URL) {
      throw refuse('a POST to anything but the log search');
    }
    return url;
  }
  if (method !== 'GET') {
    throw refuse(`the method ${cleanText(method, 20)}`);
  }
  if (body !== undefined) {
    throw refuse('a GET with a body');
  }
  const target = new URL(url);
  if (
    target.protocol !== 'https:' ||
    target.username ||
    target.password ||
    target.port ||
    target.hash
  ) {
    throw refuse('an address of an unusual form');
  }
  const params = [...target.searchParams.keys()];
  for (const {project, database} of Object.values(ENVIRONMENTS)) {
    if (target.host === database) {
      // Parameters could ask the database to treat the read as something else.
      if (
        params.length ||
        !NODES.some(node => target.pathname === `/${node}.json`)
      ) {
        throw refuse('a database path that is not on the list');
      }
      return target.href;
    }
    if (
      target.host === ACCOUNTS_HOST &&
      target.pathname === `/v1/projects/${project}/accounts:batchGet`
    ) {
      if (
        params.some(name => !ACCOUNT_PARAMS.includes(name)) ||
        new Set(params).size !== params.length ||
        target.searchParams.get('fields') !== ACCOUNT_FIELDS
      ) {
        throw refuse('an account listing with other fields');
      }
      return target.href;
    }
  }
  throw refuse('a host or path that is not on the list');
}

const pause = ms =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });

/**
 * The network. Returns `request(method, url, body)`, which sends a JSON request
 * and returns the parsed answer. It takes no headers from its caller: the
 * database accepts a header that turns a GET into a write.
 */
function createRequest({token, project, send = fetch, wait = pause}) {
  return async function request(method, url, body) {
    const address = assertReadOnly(method, url, body);
    const where = `${method} ${address.split('?')[0]}`;
    for (let attempt = 0; ; attempt += 1) {
      let response;
      let text;
      try {
        response = await send(address, {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            'x-goog-user-project': project,
            ...(body && {'content-type': 'application/json'}),
          },
          body: body && JSON.stringify(body),
          // A redirect would leave the list.
          redirect: 'error',
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        text = await response.text();
      } catch (error) {
        const reason = error.cause?.code ?? error.cause?.message;
        throw new Error(
          `${where}\nRequest failed: ${cleanText(reason ?? error.message)}`,
        );
      }
      if (response.status === 429 && attempt < MAX_WAITS) {
        await wait(WAIT_MS);
      } else if (!response.ok) {
        const hint = [401, 403].includes(response.status)
          ? `\n${AUTH_HINT}`
          : '';
        const error = new Error(
          `${where}\nHTTP ${response.status}: ${cleanText(text)}${hint}`,
        );
        error.status = response.status;
        throw error;
      } else {
        try {
          return JSON.parse(text);
        } catch {
          // The body is people's data, so it isn't quoted here.
          throw new Error(`${where}\nThe answer is not JSON.`);
        }
      }
    }
  };
}

/** The token of the `gcloud` login. The only other program this tool runs. */
function gcloudToken() {
  let token = '';
  try {
    token = execFileSync('gcloud', ['auth', 'print-access-token'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: TIMEOUT_MS,
    }).trim();
  } catch {
    // Reported below, together with an empty answer.
  }
  if (!/^[!-~]+$/.test(token)) {
    throw new Error(`No access token from gcloud.\n${AUTH_HINT}`);
  }
  return token;
}

/** One database node, whole. */
function readNode(request, env, node) {
  return request('GET', `https://${ENVIRONMENTS[env].database}/${node}.json`);
}

/** Calls `onPage` with each page of accounts. */
async function readAccounts(request, env, onPage) {
  const {project} = ENVIRONMENTS[env];
  let pageToken;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(
      `https://${ACCOUNTS_HOST}/v1/projects/${project}/accounts:batchGet`,
    );
    url.searchParams.set('fields', ACCOUNT_FIELDS);
    url.searchParams.set('maxResults', String(PAGE_SIZE));
    if (pageToken) {
      url.searchParams.set('nextPageToken', pageToken);
    }
    const body = await request('GET', url.href);
    onPage(body.users ?? []);
    pageToken = body.nextPageToken;
    if (!pageToken) {
      return;
    }
  }
  throw new Error('Too many pages of accounts.');
}

/**
 * Calls `onPage` with each page of `product_event` lines since `since`, and
 * returns where they came from: the bucket of their own, or the default one
 * while that doesn't exist yet.
 */
async function readEvents(request, env, since, onPage) {
  const {project} = ENVIRONMENTS[env];
  const search = async resource => {
    let pageToken;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const body = await request('POST', LOGS_URL, {
        resourceNames: [resource],
        filter: `jsonPayload.message="product_event" AND timestamp>="${new Date(since).toISOString()}"`,
        orderBy: 'timestamp asc',
        pageSize: PAGE_SIZE,
        ...(pageToken && {pageToken}),
      });
      onPage(body.entries ?? []);
      pageToken = body.nextPageToken;
      if (!pageToken) {
        return;
      }
    }
    throw new Error('Too many pages of events. Ask for fewer days.');
  };
  try {
    await search(
      `projects/${project}/locations/${EVENTS_LOCATION}/buckets/${EVENTS_BUCKET}/views/_AllLogs`,
    );
    return EVENTS_BUCKET;
  } catch (error) {
    if (error.status !== 404) {
      throw error;
    }
  }
  await search(`projects/${project}`);
  return 'default';
}

export {
  ACCOUNT_FIELDS,
  ENVIRONMENTS,
  LOGS_URL,
  NODES,
  assertReadOnly,
  createRequest,
  gcloudToken,
  readAccounts,
  readEvents,
  readNode,
};
