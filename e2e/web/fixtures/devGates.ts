import type {Page} from '@playwright/test';

/**
 * How long the verify-email modal can take to mount after Home is visible.
 */
const LATE_GATE_WAIT = 1500;

/**
 * Whether the signed-in Firebase user is already email-verified, read from the
 * auth record Firebase keeps in IndexedDB (`firebaseLocalStorageDb`, store
 * `firebaseLocalStorage`, key `firebase:authUser:<apiKey>:[DEFAULT]`).
 *
 * This mirrors the app's gate, `UserUtils.shouldShowVerifyEmailModal`
 * (src/libs/UserUtils.ts): the modal shows for `!!user && !user.emailVerified`,
 * unless the dev-only skip flag is set. That flag lives in module memory and is
 * cleared by every page load, so a fresh boot never has it set.
 *
 * Returns true only when a stored user explicitly says `emailVerified: true`.
 * A missing database, store or record, or any read error, returns false, which
 * is the safe default (keep the wait).
 */
export async function isAccountEmailVerified(page: Page): Promise<boolean> {
  return page
    .evaluate(
      () =>
        new Promise<boolean>(resolve => {
          // Never hang the test if no IndexedDB event fires.
          setTimeout(() => resolve(false), 1000);
          try {
            // No version: opening a missing database would create it empty at
            // v1 and Firebase would later skip its own upgrade. Abort the
            // upgrade so the probe never creates it.
            const open = indexedDB.open('firebaseLocalStorageDb');
            open.onupgradeneeded = () => {
              open.transaction?.abort();
              resolve(false);
            };
            open.onblocked = () => resolve(false);
            open.onerror = () => resolve(false);
            open.onsuccess = () => {
              const db = open.result;
              try {
                if (!db.objectStoreNames.contains('firebaseLocalStorage')) {
                  db.close();
                  resolve(false);
                  return;
                }
                const req = db
                  .transaction('firebaseLocalStorage', 'readonly')
                  .objectStore('firebaseLocalStorage')
                  .getAll();
                req.onerror = () => {
                  db.close();
                  resolve(false);
                };
                req.onsuccess = () => {
                  db.close();
                  const records = req.result as Array<{
                    fbase_key?: string;
                    value?: {emailVerified?: unknown};
                  }>;
                  const user = records.find(
                    r =>
                      typeof r.fbase_key === 'string' &&
                      r.fbase_key.startsWith('firebase:authUser:'),
                  );
                  resolve(user?.value?.emailVerified === true);
                };
              } catch {
                db.close();
                resolve(false);
              }
            };
          } catch {
            resolve(false);
          }
        }),
    )
    .catch(() => false);
}

/**
 * Drive the app from just-after-sign-in (or a fresh authenticated page load) to
 * the Home screen, clearing the dev-build gates that can sit in between:
 *
 *   - the **email-verification** screen. Dev/staging/adhoc builds expose a
 *     "Skip verification (dev only)" action; for an unverified account this gate
 *     is re-shown on every fresh load, so authenticated navigations need to
 *     clear it too (not just sign-in).
 *   - the **updated terms-of-service** consent sheet (checkbox + "Confirm").
 *   - the Home feed's **one-time screen** (docs/session-feed.md, 8.10), shown
 *     over Home while `SESSION_FEED` is on and the account hasn't been past it.
 *     Continue keeps "Friends", what a session gets anyway, and the server
 *     stores that the account saw it, so later runs don't meet it again.
 *
 * All are best-effort: an already-verified account that has accepted the
 * current terms goes straight to Home and the loop exits on the first check
 * (without the late-gate wait, see below).
 * The suite runs against the dev/staging build (`npm run web`, preview channel),
 * where the skip action exists; on a production build it would not, and a
 * verified account would not see the gate at all.
 */
export async function reachAuthenticatedApp(page: Page): Promise<void> {
  const home = page.getByTestId('Home Screen');
  const skipVerification = page.getByRole('button', {
    name: 'Skip verification (dev only)',
  });
  const confirmTerms = page.getByRole('button', {name: 'Confirm'});
  const agreeToTerms = page.getByRole('checkbox').first();
  const feedIntroContinue = page.getByTestId('feed-intro-continue');

  // Every gate interaction below is BOUNDED. A blind `.click()` inherits the
  // (90 s) test/fixture timeout, so when the verify-email modal overlays a Home
  // that is still settling on a cold boot, Playwright's actionability wait can
  // burn the whole budget on a single click — the cause of the first-attempt
  // sign-in flake (the fixture timed out mid-click even though Home had already
  // rendered). A short per-click budget fails fast and lets the loop re-try once
  // the page settles, then fall through to the Home check below. Home being up
  // is the real success signal; the gates are best-effort and re-cleared on
  // later loads (the worker session's auth token is already valid by then).
  const GATE_CLICK_TIMEOUT = 4_000;
  const GATE_DISMISS_TIMEOUT = 4_000;

  // A couple of gates can stack between sign-in and Home; clear whatever is up
  // until Home renders (or we run out of attempts and assert below).
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (await home.isVisible().catch(() => false)) {
      // VerifyEmailModal can mount ~1 s after Home (fires after the Firebase auth
      // callback) and covers the NavigationRoot with a high z-index. Playwright's
      // isVisible() is z-index-blind, so Home looks reachable while the modal
      // swallows every click. For an unverified account, wait for the late-gate
      // window, then check once more before declaring success.
      //
      // The modal only mounts when the account is unverified (see
      // `isAccountEmailVerified`), so for a verified account the wait buys
      // nothing and is skipped. The check below still runs, just without the
      // sleep. Anything unreadable counts as unverified and keeps the wait.
      if (!(await isAccountEmailVerified(page))) {
        await page.waitForTimeout(LATE_GATE_WAIT);
      }
      const lateGateVisible =
        (await skipVerification.isVisible().catch(() => false)) ||
        (await confirmTerms.isVisible().catch(() => false)) ||
        (await feedIntroContinue.isVisible().catch(() => false));
      if (!lateGateVisible) {
        return;
      }
    }

    if (await confirmTerms.isVisible().catch(() => false)) {
      if (await agreeToTerms.isVisible().catch(() => false)) {
        await agreeToTerms.click({timeout: GATE_CLICK_TIMEOUT}).catch(() => {});
      }
      await confirmTerms.click({timeout: GATE_CLICK_TIMEOUT}).catch(() => {});
      // Converge on the gate actually clearing rather than racing the next
      // iteration; bounded so a click that didn't land just re-tries next pass.
      await confirmTerms
        .waitFor({state: 'hidden', timeout: GATE_DISMISS_TIMEOUT})
        .catch(() => {});
    } else if (await feedIntroContinue.isVisible().catch(() => false)) {
      await feedIntroContinue
        .click({timeout: GATE_CLICK_TIMEOUT})
        .catch(() => {});
      await feedIntroContinue
        .waitFor({state: 'hidden', timeout: GATE_DISMISS_TIMEOUT})
        .catch(() => {});
    } else if (await skipVerification.isVisible().catch(() => false)) {
      await skipVerification
        .click({timeout: GATE_CLICK_TIMEOUT})
        .catch(() => {});
      await skipVerification
        .waitFor({state: 'hidden', timeout: GATE_DISMISS_TIMEOUT})
        .catch(() => {});
    } else {
      // Neither a gate nor Home is up yet (cold first paint) — wait for the next
      // screen to mount before retrying.
      await home
        .or(skipVerification)
        .or(confirmTerms)
        .or(feedIntroContinue)
        .first()
        .waitFor({state: 'visible', timeout: 15_000})
        .catch(() => {});
    }
  }

  // Final assertion: Home being up is the real success signal — surfaces a clear
  // failure if it never came up.
  await home.waitFor({state: 'visible'});
}
