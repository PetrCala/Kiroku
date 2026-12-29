import type {APIResponse, Route} from '@playwright/test';

/**
 * The server's answer to the request that `route` holds, whatever its status.
 * `undefined` when the server couldn't be reached: the request has then failed
 * for the app too, as it would have without the route, and the handler has
 * nothing left to do.
 *
 * For every handler that asks the server itself. An error out of a plain
 * `route.fetch()` quotes the request's headers, the account's token included,
 * and the reporter prints that into the CI log, which is public.
 */
export async function fetchAnswer(
  route: Route,
): Promise<APIResponse | undefined> {
  try {
    return await route.fetch();
  } catch {
    await route.abort();
    return undefined;
  }
}
