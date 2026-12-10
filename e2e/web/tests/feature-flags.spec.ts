import type {Locator, Page} from '@playwright/test';
import {test, expect} from '../fixtures/auth';
import {HomePage} from '../pages/HomePage';
import {reachAuthenticatedApp} from '../fixtures/devGates';
import {trackErrors} from '../fixtures/consoleErrors';
import {
  emitConfigUpdate,
  overrideRemoteFeatureFlags,
  readPersistedFeatureFlags,
} from '../fixtures/featureFlags';

/**
 * Remote feature-flag overrides (`config.feature_flags`, see
 * contributingGuides/FEATURE_FLAGS.md). Overrides are injected into the
 * app-open response or a simulated `config` broadcast, never written to the
 * dev RTDB: its `config` node is global and shared by every dev user and test
 * run.
 *
 * These check that an override reaches the app and is stored. How a flag
 * resolves from the stored value (booleans only, compile-time default, hook
 * re-render) is covered by __tests__/unit/FeatureFlags.test.ts. No flag gates
 * a plain on-screen element on web right now, so there is no UI probe.
 */

// A name no code reads, so storing it can't change how the app behaves.
const PROBE = 'E2E_PROBE';

// The Home calendar header renders the visible month as `MMM yyyy`
// (CONST.DATE.MONTH_YEAR_ABBR_FORMAT); it opens on the current month.
const monthLabel = new Date().toLocaleDateString('en-US', {
  month: 'short',
  year: 'numeric',
});

function calendarMonthText(page: Page): Locator {
  return page.getByText(monthLabel, {exact: true});
}

type RemoteFlags = Awaited<ReturnType<typeof overrideRemoteFeatureFlags>>;

/** Wait until Onyx has persisted exactly `flags` as the config overrides. */
async function expectStoredOverrides(
  page: Page,
  flags: Record<string, unknown>,
): Promise<void> {
  await expect
    .poll(() => readPersistedFeatureFlags(page), {
      message: 'config.feature_flags persisted by Onyx',
    })
    .toEqual(flags);
}

/**
 * Boot Home with `flags` as the served overrides and wait until Onyx has stored
 * them and the calendar has rendered. Waiting for storage (not just the
 * response) matters: the app applies the app-open data asynchronously, so a
 * config broadcast sent any earlier would be overwritten by it.
 */
async function launchHome(
  page: Page,
  flags: Record<string, unknown>,
): Promise<RemoteFlags> {
  const remote = await overrideRemoteFeatureFlags(page, flags);
  const appOpened = remote.nextAppOpen();
  await new HomePage(page).goto();
  await appOpened;
  await expectStoredOverrides(page, flags);
  await expect(calendarMonthText(page)).toBeVisible();
  return remote;
}

/** Reload the app, as a user relaunching it, and wait for Home again. */
async function relaunch(page: Page, remote: RemoteFlags): Promise<void> {
  const appOpened = remote.nextAppOpen();
  await page.reload();
  await reachAuthenticatedApp(page);
  await appOpened;
  await expect(calendarMonthText(page)).toBeVisible();
}

test.describe('remote feature flags', () => {
  test('an override on the app-open response is stored', async ({
    authedPage,
  }) => {
    const errors = trackErrors(authedPage);
    await launchHome(authedPage, {[PROBE]: true});

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });

  test('a config broadcast stores an override and clears it again', async ({
    authedPage,
  }) => {
    const errors = trackErrors(authedPage);
    const remote = await launchHome(authedPage, {});

    // An admin PUT: the server holds the override (later app opens serve it)
    // and broadcasts the new config.
    const overrides = {[PROBE]: true};
    remote.set(overrides);
    await emitConfigUpdate(authedPage, {
      ...remote.lastServedConfig(),
      feature_flags: overrides,
    });
    await expectStoredOverrides(authedPage, overrides);

    await relaunch(authedPage, remote);
    await expectStoredOverrides(authedPage, overrides);

    // The admin DELETE: the override is cleared.
    remote.set({});
    await emitConfigUpdate(authedPage, {
      ...remote.lastServedConfig(),
      feature_flags: {},
    });
    await expectStoredOverrides(authedPage, {});

    expect(errors, `Unexpected console errors:\n${errors.join('\n')}`).toEqual(
      [],
    );
  });
});
