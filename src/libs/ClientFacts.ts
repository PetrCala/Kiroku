import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
import pkg from '../../package.json';
import type Environment from './Environment/getEnvironment/types';

const DEVICE_PLATFORMS = {
  [CONST.PLATFORM.IOS]: 'ios',
  [CONST.PLATFORM.ANDROID]: 'android',
  [CONST.PLATFORM.WEB]: 'web',
} as const;

const INSTALLS = {
  [CONST.ENVIRONMENT.PROD]: 'store',
  [CONST.ENVIRONMENT.STAGING]: 'internal',
  [CONST.ENVIRONMENT.ADHOC]: 'adhoc',
  [CONST.ENVIRONMENT.DEV]: 'dev',
  [CONST.ENVIRONMENT.TEST]: 'dev',
} as const;

/** The versions kiroku-api takes. */
const APP_VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}(?:-\d{1,6})?$/;

/**
 * What the app tells kiroku-api about itself: in the body of `/v1/events`, and
 * in a header on its requests.
 */
function getClientFacts(environment: Environment) {
  return {
    app_version: pkg.version,
    device_platform: DEVICE_PLATFORMS[getPlatform()],
    install: INSTALLS[environment],
  };
}

/**
 * The header saying the same, `<app_version> <platform> <install>`. Empty while
 * the environment isn't known yet, and when a value isn't one the server takes:
 * no header is better than a malformed one, and no request waits or fails for
 * it.
 */
function getClientHeader(
  environment: Environment | undefined,
): Record<string, string> {
  if (!environment) {
    return {};
  }
  const facts = getClientFacts(environment);
  if (
    !APP_VERSION.test(facts.app_version) ||
    !facts.device_platform ||
    !facts.install
  ) {
    return {};
  }
  return {
    [CONST.NETWORK.CLIENT_HEADER]:
      `${facts.app_version} ${facts.device_platform} ${facts.install}`,
  };
}

export {getClientFacts, getClientHeader};
