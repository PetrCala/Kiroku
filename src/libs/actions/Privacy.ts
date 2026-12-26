import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as ErrorUtils from '@libs/ErrorUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PrivacyActionState} from '@src/types/onyx';
import type {Errors} from '@src/types/onyx/OnyxCommon';
import * as FriendSuggestions from './FriendSuggestions';

/**
 * Privacy settings, through kiroku-api `API.write` calls (the data-visibility
 * ones were direct Firebase RTDB writes in `src/database/privacy.ts` before).
 * Authority is server-side: the owner uid is derived from the caller's Firebase
 * ID token, so callers pass only the target value (and the friend's id for the
 * per-friend toggle).
 *
 * `API.write` never reports a refusal back to its caller, so the outcome lives
 * in Onyx. The new value goes where the setting is stored at once, and is put
 * back on top of any read that lands while the write is queued.
 * `PRIVACY_METADATA` says the write is pending, and keeps the error when the
 * server refuses it, after the value has been rolled back.
 */

const {UPDATE} = CONST.RED_BRICK_ROAD_PENDING_ACTION;

/** One setting that is on or off. */
type PrivacyFlag = {
  /** Where the setting is stored */
  key:
    | typeof ONYXKEYS.DATA_VISIBILITY
    | typeof ONYXKEYS.FRIEND_SUGGESTIONS
    | typeof ONYXKEYS.PREFERENCES;

  /** The patch of `key` for a value */
  valuePatch: (value: boolean) => Record<string, unknown>;

  /** The `PRIVACY_METADATA` patch for a state */
  metadataPatch: (state: PrivacyActionState) => Record<string, unknown>;
};

/** What the caller knows about the setting's earlier writes. */
type WriteState = PrivacyActionState | null | undefined;

const getSaveError = () =>
  ErrorUtils.getMicroSecondOnyxErrorWithTranslationKey(
    'privacyScreen.error.save',
  );

function getFlagOnyxData(
  flag: PrivacyFlag,
  next: boolean,
  state: WriteState,
  errors: Errors = getSaveError(),
) {
  // A write still pending may yet be refused, so a rollback goes back to the
  // value from before the first of them, not to the one on screen. With none
  // pending, that is the opposite of the value asked for.
  const valueBeforePending = state?.pendingAction
    ? state.valueBeforePending === true
    : !next;

  const setValue = (value: boolean): OnyxUpdate => ({
    onyxMethod: Onyx.METHOD.MERGE,
    key: flag.key,
    value: flag.valuePatch(value),
  });
  const setState = (nextState: PrivacyActionState): OnyxUpdate => ({
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.PRIVACY_METADATA,
    value: flag.metadataPatch(nextState),
  });
  const settled = {pendingAction: null, valueBeforePending: null};

  return {
    optimisticData: [
      setValue(next),
      setState({pendingAction: UPDATE, errors: null, valueBeforePending}),
    ],
    rebaseData: [setValue(next)],
    successData: [setState(settled)],
    failureData: [setValue(valueBeforePending), setState({...settled, errors})],
  };
}

/**
 * Hide (`true`) or reveal (`false`) the caller's drinking data from all friends.
 * Call it to change the setting, with the setting's `PRIVACY_METADATA` state.
 */
function setHideFromAllFriends(hidden: boolean, state: WriteState) {
  API.write(
    WRITE_COMMANDS.SET_HIDE_FROM_ALL_FRIENDS,
    {hidden},
    getFlagOnyxData(
      {
        key: ONYXKEYS.DATA_VISIBILITY,
        valuePatch: value => ({hide_from_all: value || null}),
        metadataPatch: next => ({hideFromAll: next}),
      },
      hidden,
      state,
    ),
  );
}

/**
 * Hide (`true`) or reveal (`false`) the caller's drinking data from one friend.
 * Call it to change the setting, with the setting's `PRIVACY_METADATA` state.
 */
function setFriendDataHidden(
  friendUid: string,
  hidden: boolean,
  state: WriteState,
) {
  API.write(
    WRITE_COMMANDS.SET_FRIEND_DATA_HIDDEN,
    {friendUid, hidden},
    getFlagOnyxData(
      {
        key: ONYXKEYS.DATA_VISIBILITY,
        valuePatch: value => ({hidden_from: {[friendUid]: value || null}}),
        metadataPatch: next => ({hiddenFrom: {[friendUid]: next}}),
      },
      hidden,
      state,
    ),
  );
}

/**
 * Suggest people to the user (`true`), or stop (docs/friend-suggestions.md, 7).
 * Switching it on also ends "Hide for 30 days", and forgets when the server was
 * last asked, so Home asks again. Call it to change the setting, with the
 * setting's `PRIVACY_METADATA` state.
 */
function setFriendSuggestionsEnabled(isEnabled: boolean, state: WriteState) {
  const errors = getSaveError();
  const onyxData = getFlagOnyxData(
    {
      key: ONYXKEYS.FRIEND_SUGGESTIONS,
      valuePatch: value =>
        value
          ? {is_off: null, snoozed_until: null, fetched_at: null}
          : {is_off: true, items: null},
      metadataPatch: next => ({friendSuggestions: next}),
    },
    isEnabled,
    state,
    errors,
  );
  onyxData.rebaseData.forEach(change =>
    FriendSuggestions.keepOverAnswer(change, errors),
  );
  API.write(
    WRITE_COMMANDS.SET_FRIEND_SUGGESTIONS_ENABLED,
    {enabled: isEnabled},
    onyxData,
  );
}

/**
 * Keep the user out of other people's suggestions (`true`), or let them be
 * suggested again (`false`). Call it to change the setting, with the setting's
 * `PRIVACY_METADATA` state.
 */
function setHideFromSuggestions(hidden: boolean, state: WriteState) {
  API.write(
    WRITE_COMMANDS.SET_HIDE_FROM_SUGGESTIONS,
    {hidden},
    getFlagOnyxData(
      {
        key: ONYXKEYS.DATA_VISIBILITY,
        valuePatch: value => ({hide_from_suggestions: value || null}),
        metadataPatch: next => ({hideFromSuggestions: next}),
      },
      hidden,
      state,
    ),
  );
}

/**
 * Let the app count which parts of it are used (`true`), or stop it
 * (docs/experiments.md §4). Call it to change the setting, with the setting's
 * `PRIVACY_METADATA` state.
 */
function setUsageDataEnabled(isEnabled: boolean, state: WriteState) {
  API.write(
    WRITE_COMMANDS.UPDATE_PREFERENCES,
    {usage_data_enabled: isEnabled},
    getFlagOnyxData(
      {
        key: ONYXKEYS.PREFERENCES,
        valuePatch: value => ({usage_data_enabled: value}),
        metadataPatch: next => ({usageData: next}),
      },
      isEnabled,
      state,
    ),
  );
}

function clearHideFromAllError() {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {hideFromAll: {errors: null}});
}

function clearFriendSuggestionsError() {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {friendSuggestions: {errors: null}});
}

function clearHideFromSuggestionsError() {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {hideFromSuggestions: {errors: null}});
}

function clearUsageDataError() {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {usageData: {errors: null}});
}

function clearFriendHiddenError(friendUid: string) {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {
    hiddenFrom: {[friendUid]: {errors: null}},
  });
}

export {
  setHideFromAllFriends,
  setFriendDataHidden,
  setFriendSuggestionsEnabled,
  setHideFromSuggestions,
  setUsageDataEnabled,
  clearHideFromAllError,
  clearFriendSuggestionsError,
  clearHideFromSuggestionsError,
  clearUsageDataError,
  clearFriendHiddenError,
};
