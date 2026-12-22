import {test as authTest, expect} from './auth';
import {deleteSessionViaApi, trackApiAccess} from './idempotency';

type SessionCleanup = {
  /** Have `sessionId` deleted once the test is over, however it went. */
  add: (sessionId: string) => void;
};

/**
 * `authedPage` plus `sessionCleanup`, which deletes a test's sessions straight
 * through the API. Deleting a saved session in the UI holds the request for the
 * undo window (`CONST.SESSION.UNDO_WINDOW_MS`), which a test that only tidies
 * up has no reason to wait out. A spec that is about deleting does it in the UI.
 */
export const test = authTest.extend<{sessionCleanup: SessionCleanup}>({
  sessionCleanup: async ({authedPage: page}, use) => {
    // Listening from here, ahead of the test's first navigation.
    const apiAccess = trackApiAccess(page);
    const sessionIds = new Set<string>();
    await use({add: sessionId => sessionIds.add(sessionId)});
    if (sessionIds.size === 0) {
      return;
    }

    // Stop the app first: a write still in its queue could put a session back
    // after the delete. Then let the route handlers still talking to the
    // server finish.
    // A page that won't leave must not keep the delete from being tried.
    await page.goto('about:blank', {timeout: 5_000}).catch(() => {
      console.warn('Could not stop the app before deleting its sessions');
    });
    await page.unrouteAll({behavior: 'wait'}).catch(() => {});

    const api = apiAccess();
    if (!api) {
      throw new Error(
        `Could not delete ${[...sessionIds].join(', ')}: the app sent no authenticated API request`,
      );
    }
    for (const sessionId of sessionIds) {
      await deleteSessionViaApi(page, api, sessionId);
    }
  },
});

export {expect};
