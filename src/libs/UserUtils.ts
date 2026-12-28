import Onyx from 'react-native-onyx';
import type {OnyxEntry} from 'react-native-onyx';
import CONST from '@src/CONST';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';
import ONYXKEYS from '@src/ONYXKEYS';
import type {User} from 'firebase/auth';
import type {UserDataList, UserPrivateData} from '@src/types/onyx/UserData';

let appUpdateDismissed: OnyxEntry<Timestamp | null> = null;
Onyx.connect({
  key: ONYXKEYS.APP_UPDATE_DISMISSED,
  callback: val => {
    appUpdateDismissed = val;
  },
});

/**
 * Non-production-only session bypass for the mandatory email-verification modal.
 * Set by the "Skip verification (dev only)" affordance inside VerifyEmailModal.
 * Module-scoped so it resets on every cold app restart — there is no Onyx
 * persistence by design, and no clearing on logout (the bypass is per-device
 * session, not per-user, so QA cycles don't re-trigger the modal on every
 * sign-out/sign-in).
 */
let devBypassEmailVerification = false;

function setDevBypassEmailVerification(bypass: boolean): void {
  devBypassEmailVerification = bypass;
}

/**
 * Returns the current user's supporter status from private data, with safe
 * defaults. Undefined fields read as a non-supporter — mirrors the
 * onboarding-epic convention of treating absent flags as the "off" state.
 * Pass the value of `ONYXKEYS.USER_PRIVATE_DATA` from the caller (e.g. via
 * `useOnyx`) to keep this selector pure.
 */
function getCurrentUserSupporterStatus(
  privateData: OnyxEntry<UserPrivateData>,
): Required<Pick<UserPrivateData, 'is_supporter'>> &
  Pick<
    UserPrivateData,
    | 'supporter_since'
    | 'supporter_tier'
    | 'supporter_expires_at'
    | 'supporter_status'
  > {
  return {
    is_supporter: privateData?.is_supporter ?? false,
    supporter_since: privateData?.supporter_since ?? null,
    supporter_tier: privateData?.supporter_tier ?? null,
    supporter_expires_at: privateData?.supporter_expires_at ?? null,
    supporter_status: privateData?.supporter_status ?? null,
  };
}

/**
 * Public-facing supporter check that works for any user (current or friend).
 * Reads the public mirror written server-side by the RevenueCat webhook.
 * Falls back to the caller-supplied private flag when querying self, so the
 * badge renders correctly even before the webhook has caught up. Pass Onyx
 * data in from `useOnyx` to keep this selector pure.
 */
function getUserIsSupporter(
  userId: UserID | undefined,
  userDataList: OnyxEntry<UserDataList>,
  currentUserId?: UserID,
  currentUserPrivateData?: OnyxEntry<UserPrivateData>,
): boolean {
  if (!userId) {
    return false;
  }
  const publicFlag = userDataList?.[userId]?.is_supporter ?? false;
  if (userId === currentUserId) {
    return currentUserPrivateData?.is_supporter ?? publicFlag;
  }
  return publicFlag;
}

function shouldShowVerifyEmailModal(user: User | null): boolean {
  if (devBypassEmailVerification) {
    return false;
  }
  return !!user && !user.emailVerified;
}

/**
 * Determines if the update modal should be shown based on the given parameters.
 *
 * @param updateAvailable Whether an update is available
 * @param updateRequired Whether an update is required
 * @returns A boolean indicating whether the update modal should be shown
 */
function shouldShowUpdateModal(
  updateAvailable: boolean,
  updateRequired: boolean,
): boolean {
  const updateDismissedRecently =
    appUpdateDismissed &&
    appUpdateDismissed > Date.now() - CONST.APP_UPDATE.DISMISS_TIME;
  return updateAvailable && !updateRequired && !updateDismissedRecently;
}

export {
  getCurrentUserSupporterStatus,
  getUserIsSupporter,
  setDevBypassEmailVerification,
  shouldShowVerifyEmailModal,
  shouldShowUpdateModal,
};
