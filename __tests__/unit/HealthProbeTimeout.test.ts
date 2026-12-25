/**
 * On Android, a connection that died with its network is only noticed when the
 * health probe runs into the read timeout that HealthProbeTimeout.kt gives it.
 * If the path or the order of the two timeouts changes on one side only, the
 * app stays offline after airplane mode again (seen on Android 7), and no other
 * test would show it: the emulator tests are started by hand.
 */
import {readFileSync} from 'fs';
import {join} from 'path';
import {API_PROBE_TIMEOUT_MS} from '@context/global/UserConnectionContext';
import {KIROKU_DIRECT_PATHS} from '@libs/API/kirokuRoutes';

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

const KOTLIN_DIR = join(
  __dirname,
  '../../android/app/src/main/java/com/alcohol_tracker',
);
const healthProbeTimeout = readFileSync(
  join(KOTLIN_DIR, 'HealthProbeTimeout.kt'),
  'utf8',
);
const mainApplication = readFileSync(
  join(KOTLIN_DIR, 'MainApplication.kt'),
  'utf8',
);

describe('HealthProbeTimeout.kt', () => {
  it('watches the path the probe asks for', () => {
    const path = /HEALTH_PATH = "([^"]+)"/.exec(healthProbeTimeout)?.[1];

    expect(path).toBe(KIROKU_DIRECT_PATHS.HEALTHZ);
  });

  it('times out before JavaScript aborts the probe', () => {
    const timeout = Number(
      /READ_TIMEOUT_MS = (\d+)/.exec(healthProbeTimeout)?.[1],
    );

    expect(timeout).toBeGreaterThan(0);
    expect(timeout).toBeLessThan(API_PROBE_TIMEOUT_MS);
  });

  it('is installed before React Native starts', () => {
    const installed = mainApplication.indexOf('HealthProbeTimeout.install()');

    expect(installed).toBeGreaterThan(-1);
    expect(installed).toBeLessThan(mainApplication.indexOf('loadReactNative('));
  });
});
