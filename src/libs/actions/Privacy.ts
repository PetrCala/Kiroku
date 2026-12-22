import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as ErrorUtils from '@libs/ErrorUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PrivacyActionState} from '@src/types/onyx';

/**
 * Data-visibility actions, cut over from direct Firebase RTDB writes
 * (`src/database/privacy.ts`) to kiroku-api `API.write` calls. Authority is
 * server-side: the owner uid is derived from the caller's Firebase ID token, so
 * callers pass only the target value (and the friend's id for the per-friend
 * toggle).
 *
 * `API.write` never reports a refusal back to its caller, so the outcome lives
 * in Onyx. The new value goes into `DATA_VISIBILITY` at once and is put back on
 * top of any read that lands while the write is queued. `PRIVACY_METADATA` says
 * the write is pending, and keeps the error when the server refuses it, after
 * the value has been rolled back.
 */

const {UPDATE} = CONST.RED_BRICK_ROAD_PENDING_ACTION;

/** One visibility setting: all friends, or one of them. */
type VisibilityFlag = {
  /** The `DATA_VISIBILITY` patch for a value; `null` removes the setting */
  visibilityPatch: (value: true | null) => Record<string, unknown>;

  /** The `PRIVACY_METADATA` patch for a state */
  metadataPatch: (state: PrivacyActionState) => Record<string, unknown>;
};

/** What the caller knows about the setting's earlier writes. */
type WriteState = PrivacyActionState | null | undefined;

function getVisibilityOnyxData(
  flag: VisibilityFlag,
  hidden: boolean,
  state: WriteState,
) {
  // A write still pending may yet be refused, so a rollback goes back to the
  // value from before the first of them, not to the one on screen. With none
  // pending, that is the opposite of the value asked for.
  const valueBeforePending = state?.pendingAction
    ? state.valueBeforePending === true
    : !hidden;

  const setValue = (value: boolean): OnyxUpdate => ({
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.DATA_VISIBILITY,
    value: flag.visibilityPatch(value || null),
  });
  const setState = (next: PrivacyActionState): OnyxUpdate => ({
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.PRIVACY_METADATA,
    value: flag.metadataPatch(next),
  });
  const settled = {pendingAction: null, valueBeforePending: null};

  return {
    optimisticData: [
      setValue(hidden),
      setState({pendingAction: UPDATE, errors: null, valueBeforePending}),
    ],
    rebaseData: [setValue(hidden)],
    successData: [setState(settled)],
    failureData: [
      setValue(valueBeforePending),
      setState({
        ...settled,
        errors: ErrorUtils.getMicroSecondOnyxErrorWithTranslationKey(
          'privacyScreen.error.save',
        ),
      }),
    ],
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
    getVisibilityOnyxData(
      {
        visibilityPatch: value => ({hide_from_all: value}),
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
    getVisibilityOnyxData(
      {
        visibilityPatch: value => ({hidden_from: {[friendUid]: value}}),
        metadataPatch: next => ({hiddenFrom: {[friendUid]: next}}),
      },
      hidden,
      state,
    ),
  );
}

function clearHideFromAllError() {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {hideFromAll: {errors: null}});
}

function clearFriendHiddenError(friendUid: string) {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {
    hiddenFrom: {[friendUid]: {errors: null}},
  });
}

export {
  setHideFromAllFriends,
  setFriendDataHidden,
  clearHideFromAllError,
  clearFriendHiddenError,
};
