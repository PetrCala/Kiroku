import {useCallback} from 'react';
import type {User} from 'firebase/auth';
import {useFirebase} from '@context/global/FirebaseContext';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import {getDayEntryStart} from '@libs/DrinkingSessionUtils';
import * as ErrorUtils from '@libs/ErrorUtils';
import ERRORS from '@src/ERRORS';
import type {SessionOpenedFrom} from '@src/types/onyx';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import useLocalize from './useLocalize';

/** While one is being made, so that a double click doesn't make two. */
let isStarting = false;

// Module-level so React Compiler skips it: the `try/finally` it needs bails the
// compiler, and that would regress the compilation of any component that inlines
// it.
async function startEditSessionForDate(
  user: User | null,
  day: DateString,
  openedFrom: SessionOpenedFrom,
  loadingText: string,
) {
  if (isStarting) {
    return;
  }
  isStarting = true;
  try {
    await App.setLoadingText(loadingText);
    const {startTime, timezone} = getDayEntryStart(day);
    const newSession = await DS.getNewSessionToEdit(
      user,
      new Date(startTime),
      timezone,
      openedFrom,
    );
    await DS.navigateToEditSessionScreen(newSession?.id);
  } catch (error) {
    ErrorUtils.raiseAppError(ERRORS.SESSION.START_FAILED, error);
  } finally {
    isStarting = false;
    await App.setLoadingText(null);
  }
}

/**
 * Returns a callback that creates a new editable (draft) drinking session for
 * the given day and navigates to the edit-session screen. Always operates on
 * the current user. Used by the day-overview add-session picker, and by
 * everything that opens a day to add to it (`useOpenDay`).
 */
function useStartEditSessionForDate(): (
  day: DateString,
  openedFrom: SessionOpenedFrom,
) => void {
  const {auth} = useFirebase();
  const {translate} = useLocalize();

  return useCallback(
    (day: DateString, openedFrom: SessionOpenedFrom) => {
      // startEditSessionForDate handles its own errors; the .catch is a no-op
      // to satisfy no-floating-promises.
      startEditSessionForDate(
        auth.currentUser,
        day,
        openedFrom,
        translate('liveSessionScreen.loading'),
      ).catch(() => {});
    },
    [auth, translate],
  );
}

export default useStartEditSessionForDate;
