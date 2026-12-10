import {NativeModules} from 'react-native';
import Config from 'react-native-config';
import betaChecker from '@libs/Environment/betaChecker';
import CONST from '@src/CONST';
import type Environment from './types';

let environmentPromise: Promise<Environment> | null = null;

function resolveEnvironment(): Promise<Environment> {
  return new Promise(resolve => {
    if (
      (Config?.ENVIRONMENT ?? CONST.ENVIRONMENT.DEV) === CONST.ENVIRONMENT.DEV
    ) {
      resolve(CONST.ENVIRONMENT.DEV);
      return;
    }

    if (
      (Config?.ENVIRONMENT ?? CONST.ENVIRONMENT.DEV) === CONST.ENVIRONMENT.ADHOC
    ) {
      resolve(CONST.ENVIRONMENT.ADHOC);
      return;
    }

    // If we don't use Development, and we're in the HybridApp, we should use Production
    if (NativeModules.HybridAppModule) {
      resolve(CONST.ENVIRONMENT.PROD);
      return;
    }

    // On any other build, check to see if this is a beta build
    betaChecker.isBetaBuild().then((isBeta: boolean) => {
      resolve(isBeta ? CONST.ENVIRONMENT.STAGING : CONST.ENVIRONMENT.PROD);
    });
  });
}

/**
 * Returns a promise that resolves with the current environment string value
 */
function getEnvironment(): Promise<Environment> {
  // Cache the promise, not the value: several callers ask at launch, and on
  // Android each beta check is a request to the GitHub API
  environmentPromise ??= resolveEnvironment();
  return environmentPromise;
}

export default getEnvironment;
