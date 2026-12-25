/**
 * On Android, a connection that died with its network is only noticed when a
 * request runs into the read timeout that ApiReadTimeouts.kt gives it. If the
 * paths or the order of the timeouts change on one side only, the app stays
 * offline after airplane mode again (seen on the Android 7 emulator), and no
 * other test would show it: the emulator tests are started by hand.
 */
import {readFileSync} from 'fs';
import {join} from 'path';
import {API_PROBE_TIMEOUT_MS} from '@context/global/UserConnectionContext';
import {getKirokuRoute, KIROKU_DIRECT_PATHS} from '@libs/API/kirokuRoutes';
import {
  READ_COMMANDS,
  SIDE_EFFECT_REQUEST_COMMANDS,
  WRITE_COMMANDS,
} from '@libs/API/types';

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

const KOTLIN_DIR = join(
  __dirname,
  '../../android/app/src/main/java/com/alcohol_tracker',
);
const apiReadTimeouts = readFileSync(
  join(KOTLIN_DIR, 'ApiReadTimeouts.kt'),
  'utf8',
);
const mainApplication = readFileSync(
  join(KOTLIN_DIR, 'MainApplication.kt'),
  'utf8',
);

// `timeoutSeconds` of the kiroku-api function.
const SERVER_TIMEOUT_MS = 60 * 1000;

function readString(name: string): string | undefined {
  return new RegExp(`const val ${name} = "([^"]+)"`).exec(apiReadTimeouts)?.[1];
}

function readNumber(name: string): number {
  const digits = new RegExp(`const val ${name} = ([\\d_]+)`).exec(
    apiReadTimeouts,
  )?.[1];
  return Number(digits?.replaceAll('_', ''));
}

describe('ApiReadTimeouts.kt', () => {
  it('watches the paths the app asks for', () => {
    expect(readString('PROBE_PATH')).toBe(KIROKU_DIRECT_PATHS.HEALTHZ);

    const prefix = readString('API_PATH_PREFIX');
    expect(prefix).toBeTruthy();
    const commands = [
      ...Object.values(READ_COMMANDS),
      ...Object.values(SIDE_EFFECT_REQUEST_COMMANDS),
      ...Object.values(WRITE_COMMANDS),
    ];
    const paths = [
      ...Object.values(KIROKU_DIRECT_PATHS),
      ...commands.map(command => getKirokuRoute(command)?.path),
    ];
    expect(paths.filter(path => !path?.startsWith(prefix ?? ''))).toEqual([]);
  });

  it('times out before JavaScript aborts the probe', () => {
    const timeout = readNumber('PROBE_TIMEOUT_MS');

    expect(timeout).toBeGreaterThan(0);
    expect(timeout).toBeLessThan(API_PROBE_TIMEOUT_MS);
  });

  it('gives the server all the time it has for any other request', () => {
    expect(readNumber('API_TIMEOUT_MS')).toBeGreaterThan(SERVER_TIMEOUT_MS);
  });

  it('is installed before React Native starts', () => {
    const installed = /^\s*ApiReadTimeouts\.install\(\)/m.exec(mainApplication);
    const started = /^\s*loadReactNative\(/m.exec(mainApplication);

    expect(installed).not.toBeNull();
    expect(installed?.index).toBeLessThan(started?.index ?? 0);
  });
});
