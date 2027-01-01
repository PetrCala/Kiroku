import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import type {OpenFriendPreferencesParams} from '@libs/API/parameters';
import Navigation from '@libs/Navigation/Navigation';
import {cleanSemver} from '@libs/Validation';
import {getFieldsToRestore, getValueToRestore} from '@libs/WriteRollback';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import type {Preferences, Theme, UsualDrinks} from '@src/types/onyx';
import type Response from '@src/types/onyx/Response';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';

/**
 * Preference writes, cut over from direct Firebase RTDB writes to the kiroku-api
 * `POST /v1/preferences` endpoint. The server validates the partial update and
 * writes each recognized field under `user_preferences/$uid` (the same nodes the
 * legacy writes targeted). Authority is server-side (the caller's Firebase ID
 * token), so callers pass only the changed fields.
 *
 * Reads now hydrate from Onyx (`app/open` + kiroku-api updates) rather than a
 * Firebase preferences listener — the #809 read cutover is complete.
 */

/**
 * Optimistic Onyx updates mirroring the server's `onyxData`.
 *
 * The whole partial update is merged into the `PREFERENCES` key so changes
 * (palette, toggles, etc.) reflect across the app instantly. This mirrors
 * exactly what the server does (`merge(PREFERENCES, patch)`), so re-applying
 * the same patch on the inline/pushed response is idempotent.
 *
 * `theme` and `locale` additionally have dedicated top-level Onyx keys, so they
 * are also echoed there.
 */
function preferencesOptimisticData(
  updates: Partial<Preferences>,
): OnyxUpdate[] {
  const optimisticData: OnyxUpdate[] = [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.PREFERENCES,
      value: updates,
    },
  ];
  if (updates.theme !== undefined) {
    optimisticData.push({
      onyxMethod: Onyx.METHOD.SET,
      key: ONYXKEYS.PREFERRED_THEME,
      value: updates.theme,
    });
  }
  if (updates.locale !== undefined) {
    optimisticData.push({
      onyxMethod: Onyx.METHOD.SET,
      key: ONYXKEYS.NVP_PREFERRED_LOCALE,
      value: updates.locale,
    });
  }
  return optimisticData;
}

/**
 * The changed preferences once more, when the server has them: the rollback of
 * another queued change to the same preference may have been applied in between.
 *
 * All but the newest release seen. The server keeps the highest version it was
 * sent, so its answer can hold a higher one than this device has, and this would
 * land on top of that. Nothing rolls it back either.
 */
function preferencesSuccessData(updates: Partial<Preferences>): OnyxUpdate[] {
  const {whats_new_seen_version, ...changes} = updates;
  return isEmptyObject(changes) ? [] : preferencesOptimisticData(changes);
}

/**
 * What puts the changed preferences back if the server refuses them.
 *
 * All but the marks that something was seen or answered that comes up by itself
 * once. Without its mark it comes up again at once, over Home or the live
 * session, and it has no way out but the same write.
 */
function preferencesFailureData(updates: Partial<Preferences>): OnyxUpdate[] {
  const {
    feed_intro_seen_at,
    location_prompt_seen,
    whats_new_seen_version,
    ...changes
  } = updates;
  const failureData: OnyxUpdate[] = [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.PREFERENCES,
      value: getFieldsToRestore(ONYXKEYS.PREFERENCES, [], changes),
    },
  ];
  // Merged, because a merge also removes a value that wasn't there before.
  if (updates.theme !== undefined) {
    failureData.push({
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.PREFERRED_THEME,
      value: getValueToRestore(ONYXKEYS.PREFERRED_THEME, [], updates.theme),
    });
  }
  if (updates.locale !== undefined) {
    failureData.push({
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.NVP_PREFERRED_LOCALE,
      value: getValueToRestore(
        ONYXKEYS.NVP_PREFERRED_LOCALE,
        [],
        updates.locale,
      ),
    });
  }
  return failureData;
}

/**
 * Persist a partial preferences update via kiroku-api. If the server refuses it,
 * the changed preferences go back and the user is told.
 *
 * @param options.isUserChange Whether the user changed a setting. Pass false for
 *   what the app records on its own: it goes back without a word.
 */
function updatePreferences(
  updates: Partial<Preferences>,
  {isUserChange = true}: {isUserChange?: boolean} = {},
): Promise<void> {
  const optimisticData = preferencesOptimisticData(updates);
  API.write(WRITE_COMMANDS.UPDATE_PREFERENCES, updates, {
    optimisticData,
    successData: preferencesSuccessData(updates),
    failureData: preferencesFailureData(updates),
    ...(isUserChange
      ? {refusalError: ERRORS.USER.PREFERENCES_UPDATE_FAILED}
      : {}),
  });
  return Promise.resolve();
}

/**
 * Save what the user usually drinks: the onboarding step's answer
 * (`getUsualDrinksFromOnboarding`) or a change from Settings
 * (`getUsualDrinksFromSettings`).
 *
 * It is always the whole object, empty lists included. Preferences are merged,
 * and a list is only ever replaced by another list, so one left out would keep
 * its old value on this device.
 */
function saveUsualDrinks({
  order,
  order_at: orderAt,
  servings,
}: UsualDrinks): Promise<void> {
  return updatePreferences({
    usual_drinks: {order, order_at: orderAt, servings},
  });
}

/**
 * Remember that this account has seen the what's new screen of a version, or that
 * it began with that version and has nothing to catch up on (docs/whats-new.md,
 * 4). With a build number or without.
 */
function markWhatsNewSeen(version: string): Promise<void> {
  return updatePreferences(
    {whats_new_seen_version: cleanSemver(version)},
    {isUserChange: false},
  );
}

/** Update the user's preferred theme, then navigate back. */
function updateTheme(theme: Theme): Promise<void> {
  const result = updatePreferences({theme});
  Navigation.goBack();
  return result;
}

/**
 * Read a FRIEND's rendering preferences (units→colors, drinks→units, palette)
 * via the privacy-enforced `GET /v1/users/:uid/preferences` API — replacing the
 * direct Firebase RTDB read the friend calendar used to do through
 * `useFetchData(['preferences'])`. The server gates the read (friends +
 * visibility) and delivers the prefs as onyxData under
 * `userDataList[userID].preferences`; a denied/hidden read evicts that key
 * (Kiroku #786). Returns the promise so the friend-preferences hook can settle
 * its loading state once the round-trip lands.
 */
function openFriendPreferences(userID: UserID): Promise<void | Response> {
  const parameters: OpenFriendPreferencesParams = {userID};
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  return API.makeRequestWithSideEffects(
    READ_COMMANDS.OPEN_FRIEND_PREFERENCES,
    parameters,
    {},
    CONST.API_REQUEST_TYPE.READ,
  );
}

export {
  markWhatsNewSeen,
  openFriendPreferences,
  saveUsualDrinks,
  updatePreferences,
  updateTheme,
};
