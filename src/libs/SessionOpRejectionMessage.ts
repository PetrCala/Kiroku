import type {LocaleContextProps} from '@components/LocaleContextProvider';
import CONST from '@src/CONST';
import type {SessionOpRejection, SharedSession} from '@src/types/onyx';

/**
 * What to tell the user about a change the server refused, one line per reason.
 * The change is already gone from the screen, so it says why and nothing more.
 *
 * @param rejection The refusal
 * @param shared The session it was for, for the name of who has the drink
 * @param translate From `useLocalize`
 */
function getSessionOpRejectionMessage(
  rejection: SessionOpRejection,
  shared: SharedSession | null | undefined,
  translate: LocaleContextProps['translate'],
): string {
  const CODE = CONST.SHARED_SESSION.OP_ERROR_CODE;
  switch (rejection.code) {
    case CODE.ALREADY_CLAIMED: {
      const claimedBy = rejection.claimed_by;
      const displayName = claimedBy
        ? shared?.member_profiles?.[claimedBy]?.display_name?.trim()
        : undefined;
      return displayName
        ? translate('sharedSessionOps.rejected.alreadyClaimed', {displayName})
        : translate('sharedSessionOps.rejected.alreadyClaimedGeneric');
    }
    case CODE.NOT_ADMIN:
      return translate('sharedSessionOps.rejected.notAdmin');
    case CODE.NOT_MEMBER:
      return translate('sharedSessionOps.rejected.notMember');
    case CODE.NOT_ALLOWED:
      return translate('sharedSessionOps.rejected.notAllowed');
    case CODE.NOT_TARGET:
      return translate('sharedSessionOps.rejected.notTarget');
    case CODE.NO_ENTRY:
    case CODE.ENTRY_DELETED:
      return translate('sharedSessionOps.rejected.entryGone');
    case CODE.OUTSIDE_WINDOW:
      return translate('sharedSessionOps.rejected.outsideWindow');
    case CODE.SESSION_ENDED:
      return translate('sharedSessionOps.rejected.sessionEnded');
    case CODE.BAD_TARGET:
      return translate('sharedSessionOps.rejected.badTarget');
    // Never an op's own refusal, or a refusal that gave no reason.
    case CODE.LEAVE_CURRENT_REQUIRED:
    case undefined:
    default:
      return translate('sharedSessionOps.rejected.generic');
  }
}

export default getSessionOpRejectionMessage;
