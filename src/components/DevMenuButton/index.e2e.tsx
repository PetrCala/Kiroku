/**
 * Native E2E variant: renders nothing. Resolved instead of `index.tsx` only when
 * Metro runs with `E2E_TESTING=true` (see `metro.config.js`), which is how
 * `npm run test:e2e:native` starts it.
 *
 * The real button floats over the header's right slot, so it would swallow
 * Maestro's tap on the session summary's edit button. The web build hides it
 * under browser automation for the same reason.
 */
function DevMenuButton() {
  return null;
}

DevMenuButton.displayName = 'DevMenuButton';

export default DevMenuButton;
