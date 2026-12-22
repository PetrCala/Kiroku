import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {getHostSuccessors} from './SharedSessionRights';
import {getSessionHostName, isSessionAdmin} from './SharedSessionUtils';

/**
 * What joining or sharing another session does to the shared one the user is
 * in: they leave it, and their drinks stay there. Its host hears as well what
 * becomes of it. The server hands it to whoever has been in it the longest, and
 * the last one there ends it.
 *
 * Only the shared document says who the host is; the user's own copy never
 * does. Until it is here, the line covers both.
 *
 * @param shared The shared document, if this device holds it
 */
function getLeaveCurrentNotice(
  shared: SharedSession | null | undefined,
  userID: UserID | undefined,
  translate: LocaleContextProps['translate'],
): string {
  // A repeat code fetch can leave a document that holds only the code.
  if (!shared?.members) {
    return translate('sharedSessionAdmin.leaveCurrentUnknown');
  }
  if (!isSessionAdmin(shared, userID)) {
    const hostName = getSessionHostName(shared);
    return hostName
      ? translate('sharedSessionAdmin.leaveCurrent', {displayName: hostName})
      : translate('sharedSessionAdmin.leaveCurrentGeneric');
  }
  const newHostID = getHostSuccessors(shared, userID).at(0);
  if (!newHostID) {
    return translate('sharedSessionAdmin.leaveCurrentLast');
  }
  const newHostName = shared.member_profiles?.[newHostID]?.display_name?.trim();
  return newHostName
    ? translate('sharedSessionAdmin.leaveCurrentAsHost', {
        displayName: newHostName,
      })
    : translate('sharedSessionAdmin.leaveCurrentAsHostGeneric');
}

export default getLeaveCurrentNotice;
