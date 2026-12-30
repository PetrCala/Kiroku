import Onyx from 'react-native-onyx';
import type {Auth} from 'firebase/auth';
import {deleteUser, signOut} from 'firebase/auth';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import ONYXKEYS from '@src/ONYXKEYS';
import * as Localize from '@libs/Localize';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import WatchBridge from '@libs/WatchBridge';
import {forgetOwedTurnOffs} from './Nearby';
import {reauthentificateUser, reauthenticateWithOAuth} from './User';

/**
 * Clear CloseAccount error message to hide modal
 */
function clearError() {
  Onyx.merge(ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM, {errors: null});
}

/**
 * Set default Onyx data
 */
function setDefaultData() {
  Onyx.set(ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM, {
    ...CONST.DEFAULT_CLOSE_ACCOUNT_DATA,
  });
}

function setSuccessMessage(message: string) {
  Onyx.merge(ONYXKEYS.FORMS.CLOSE_ACCOUNT_FORM, {
    success: message,
  });
}

async function closeAccount(
  auth: Auth | null,
  reasonForLeaving: string,
  password: string,
  providerId: string,
) {
  const user = auth?.currentUser;

  if (!auth || !user) {
    throw new Error('Missing data. Try reloading the page');
  }

  if (providerId === CONST.AUTH_PROVIDER.PASSWORD) {
    const authentificationResult = await reauthentificateUser(user, password);
    if (!authentificationResult) {
      throw new Error(
        Localize.translateLocal('common.error.reauthenticationFailed'),
      );
    }
  } else {
    const oauthResult = await reauthenticateWithOAuth(user, providerId);
    if (oauthResult === null) {
      return;
    }
  }

  // kiroku-api owns the RTDB graph cleanup — the user's own subtrees, their
  // removal from every friend's/requester's map, and the exit-survey reason —
  // keyed off the caller's Firebase ID token. Awaited via
  // makeRequestWithSideEffects so the Firebase Auth deletion below only runs
  // after the server cleanup succeeds AND while the token is still valid (a
  // deleted Auth user can no longer mint one). The server emits the
  // state-clearing onyxData; an empty reason is omitted so none is recorded.
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  await API.makeRequestWithSideEffects(
    WRITE_COMMANDS.CLOSE_ACCOUNT,
    reasonForLeaving ? {reasonForLeaving} : {},
  );

  // Deleting the user signs out, so the Apple Watch has to be told why first.
  await WatchBridge.markSignOut();
  try {
    await deleteUser(user);
  } catch (error) {
    const code = (error as {code?: string} | undefined)?.code;
    if (code === ERRORS.AUTH.REQUIRES_RECENT_LOGIN) {
      // Refused, so the account is still there.
      WatchBridge.cancelSignOut();
    } else if (auth.currentUser) {
      // It may be gone all the same, for instance when only the answer got
      // lost. Firebase finds that out when it's asked for a new token, and then
      // ends the login.
      WatchBridge.resumeLogin();
      auth.currentUser.getIdToken(true).catch(() => {});
    }
    throw error;
  }
  forgetOwedTurnOffs(user.uid);

  // Updating the loading state here might cause some issues
  await signOut(auth);

  setSuccessMessage(Localize.translateLocal('closeAccount.successMessage'));
}

export {
  // eslint-disable-next-line import/prefer-default-export
  clearError,
  setDefaultData,
  setSuccessMessage,
  closeAccount,
};
