// TODO this module should hold API actions related to user data
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import type {
  UpdateAutomaticTimezoneParams,
  UpdateSelectedTimezoneParams,
} from '@libs/API/parameters';
import DateUtils from '@libs/DateUtils';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import ONYXKEYS from '@src/ONYXKEYS';
import type {SelectedTimezone, Timezone} from '@src/types/onyx/UserData';

/**
 * Build the optimistic Onyx update mirroring the server's `onyxData` for a
 * timezone write — a MERGE of the full `{selected, automatic}` object onto the
 * current user's `userDataList` entry.
 */
function timezoneOptimisticData(
  currentUserID: string,
  timezone: Timezone,
): OnyxUpdate[] {
  return [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.USER_DATA_LIST,
      value: {
        [currentUserID]: {timezone},
      },
    },
  ];
}

/**
 * Persist the user's timezone via the kiroku-api preferences endpoint,
 * normalizing deprecated IANA names first. The server replaces
 * `users/$uid/timezone` with the object sent, so callers MUST pass the complete
 * `{selected, automatic}` — a partial write would drop the other field.
 */
function updateAutomaticTimezone(timezone: Timezone) {
  const auth = getFirebaseAuth();
  const currentUserID = auth.currentUser?.uid;

  if (!currentUserID) {
    return;
  }

  const formattedTimezone = DateUtils.formatToSupportedTimezone(timezone);
  const parameters: UpdateAutomaticTimezoneParams = {
    timezone: formattedTimezone,
  };

  API.write(WRITE_COMMANDS.UPDATE_AUTOMATIC_TIMEZONE, parameters, {
    optimisticData: timezoneOptimisticData(currentUserID, formattedTimezone),
  });
}

/**
 * Persist a manually selected timezone. Selecting a zone implies turning the
 * automatic setting off, so the full `{selected, automatic: false}` object is
 * written.
 */
function saveSelectedTimezone(selectedTimezone: SelectedTimezone) {
  const auth = getFirebaseAuth();
  const currentUserID = auth.currentUser?.uid;

  if (!currentUserID) {
    return;
  }

  const formattedTimezone = DateUtils.formatToSupportedTimezone({
    selected: selectedTimezone,
    automatic: false,
  });
  const parameters: UpdateSelectedTimezoneParams = {
    timezone: formattedTimezone,
  };

  API.write(WRITE_COMMANDS.UPDATE_SELECTED_TIMEZONE, parameters, {
    optimisticData: timezoneOptimisticData(currentUserID, formattedTimezone),
  });
}

export {updateAutomaticTimezone, saveSelectedTimezone};
