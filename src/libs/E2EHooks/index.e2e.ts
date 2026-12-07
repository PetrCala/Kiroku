import {LogBox} from 'react-native';

/**
 * Native e2e hooks. Metro picks this file over `index.ts` only when it runs
 * with `E2E_TESTING=true` (see `metro.config.js`), which the native e2e run
 * (`scripts/e2e-native.sh`) sets. No other build ever resolves it.
 *
 * A dev build draws LogBox toasts over the bottom of the screen, which is where
 * the tab bar and the session action buttons are, and a toast swallows the taps
 * Maestro sends there.
 */
export default function installE2EHooks() {
  LogBox.ignoreAllLogs(true);
}
