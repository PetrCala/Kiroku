import {defineConfig, devices} from '@playwright/test';
import * as path from 'node:path';
import dotenv from 'dotenv';

// Load local-only config (test-account credentials, optional base URL) from
// e2e/web/.env.e2e. In CI these values come from the job environment / GitHub
// secrets instead, so a missing file here is expected and not an error.
dotenv.config({path: path.resolve(__dirname, '.env.e2e')});

// Where the suite points.
//   - Local dev: defaults to the webpack dev server (`npm run web` ->
//     http://localhost:8082), which this config will auto-start if nothing is
//     already serving there.
//   - CI: set to the PR preview-channel URL by the `playwright` job in
//     .github/workflows/deployWeb.yml.
//   - Agent-driven verification: point PLAYWRIGHT_BASE_URL at any preview
//     channel or live site to drive that build instead.
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:8082';

// Only auto-start a local dev server when no external base URL was supplied.
// CI and agent runs target an already-deployed URL and must not boot webpack.
const shouldStartLocalServer = !process.env.PLAYWRIGHT_BASE_URL;

// The full smoke flow runs at a MOBILE viewport -- 393x852 is the
// verified-clean layout from the #934 / #1188 web QA pass and the app's primary
// surface. The wide desktop layout is covered separately by
// tests/desktop-frame.spec.ts, which drives the app at 1440x900 and asserts the
// post-#1224 phone frame (#1219): above the 800px breakpoint the app renders
// its mobile layout centered in a ~480px column instead of leaving an empty
// central pane. Those tests set their own viewport via the auth fixture, so
// this value only governs the logged-out sign-in flow.
const MOBILE_VIEWPORT = {width: 393, height: 852};

export default defineConfig({
  testDir: './tests',
  outputDir: path.resolve(__dirname, 'test-results'),
  // Every worker signs into the same dev account (one per run: the canary,
  // each preview slot and local runs have their own, see README.md), so
  // parallel workers would race on the same backend state. Keep it serial.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // The dev server serves an unminified development bundle and the Statistics
  // tab pulls ~7MB of CanvasKit WASM on first open (Skia charts), so some
  // navigations are slow. Budget generously.
  timeout: 90_000,
  expect: {timeout: 15_000},
  reporter: process.env.CI
    ? [
        [
          'html',
          {
            open: 'never',
            outputFolder: path.resolve(__dirname, 'playwright-report'),
          },
        ],
        ['list'],
      ]
    : [['list']],
  use: {
    baseURL,
    headless: true,
    viewport: MOBILE_VIEWPORT,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // Desktop Chrome engine (mouse interactions, no touch emulation), driven
      // at the mobile viewport above. We do not run Firefox/WebKit in this
      // initial pass; cross-browser is a follow-up.
      use: {...devices['Desktop Chrome'], viewport: MOBILE_VIEWPORT},
    },
  ],
  webServer: shouldStartLocalServer
    ? {
        command: 'npm run web',
        cwd: path.resolve(__dirname, '..', '..'),
        url: 'http://localhost:8082',
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      }
    : undefined,
});
