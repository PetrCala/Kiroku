import {getClientHeader} from './ClientFacts';
import {getEnvironment} from './Environment/Environment';
import type Environment from './Environment/getEnvironment/types';

// Kept here so that no request waits for it: on Android it takes a request to
// GitHub, and until that's answered the requests go without `X-Kiroku-Client`.
let environment: Environment | undefined;
getEnvironment()
  .then(name => {
    environment = name;
  })
  // Left unknown: a request goes without the header, never with an error.
  .catch(() => {});

/** The client header as far as it's known by now. */
function getCurrentClientHeader(): Record<string, string> {
  return getClientHeader(environment);
}

export default getCurrentClientHeader;
