import Onyx from 'react-native-onyx';
import * as Environment from '@libs/Environment/Environment';
import getPlatform from '@libs/getPlatform';
import ONYXKEYS from '@src/ONYXKEYS';
import pkg from '../../../package.json';
import * as NetworkStore from './NetworkStore';

let lastUpdateIDAppliedToClient = -1;
Onyx.connect({
  key: ONYXKEYS.ONYX_UPDATES_LAST_UPDATE_ID_APPLIED_TO_CLIENT,
  callback: value => {
    if (value) {
      lastUpdateIDAppliedToClient = value;
    } else {
      lastUpdateIDAppliedToClient = -1;
    }
  },
});

/**
 * Does this command require an authToken?
 */
function isAuthTokenRequired(command: string): boolean {
  return !['Log', 'Authenticate', 'BeginSignIn', 'SetPassword'].includes(
    command,
  );
}

/**
 * Adds default values to our request data
 */
export default function enhanceParameters(
  command: string,
  parameters: Record<string, unknown>,
): Record<string, unknown> {
  const finalParameters = {...parameters};

  if (isAuthTokenRequired(command) && !parameters.authToken) {
    finalParameters.authToken = NetworkStore.getAuthToken() ?? null;
  }

  // The platform helps differentiate what device type is sending the request.
  finalParameters.platform = getPlatform();

  finalParameters.api_setCookie = false;

  finalParameters.email =
    parameters.email ?? NetworkStore.getCurrentUserEmail();

  finalParameters.isFromDevEnv = Environment.isDevelopment();

  finalParameters.appversion = pkg.version;

  finalParameters.clientUpdateID = lastUpdateIDAppliedToClient;

  return finalParameters;
}
