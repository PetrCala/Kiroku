import Onyx from 'react-native-onyx';
import * as ErrorUtils from '@libs/ErrorUtils';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import type {RefusedWriteList} from '@src/types/onyx';

/** After this long the user wouldn't know what the alert is about. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * Tell the user about the writes the server refused, in one alert however many
 * there are, and forget them.
 *
 * They are forgotten first. On the web the alert stops the whole tab until it
 * is closed, so nothing could be stored behind it: another tab would show it as
 * well, and so would this one after a reload.
 */
async function tellAboutRefusedWrites(
  refusedWrites: RefusedWriteList,
): Promise<void> {
  const oldest = Date.now() - MAX_AGE_MS;
  const errors = new Set(
    Object.values(refusedWrites)
      .filter(({at}) => at >= oldest)
      .map(({error}) => error),
  );

  await Onyx.merge(
    ONYXKEYS.REFUSED_WRITES,
    Object.fromEntries(Object.keys(refusedWrites).map(id => [id, null])),
  );

  const [error] = errors;
  if (!error) {
    return;
  }
  ErrorUtils.raiseAppError(errors.size > 1 ? ERRORS.CHANGES_NOT_SAVED : error);
}

// eslint-disable-next-line import/prefer-default-export
export {tellAboutRefusedWrites};
