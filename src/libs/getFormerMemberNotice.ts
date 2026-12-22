import type {LocaleContextProps} from '@components/LocaleContextProvider';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {FormerSessionMemberStatus} from '@src/types/onyx/DrinkingSession';
import DateUtils from './DateUtils';

/**
 * What the user's own copy of a shared session says about them no longer being
 * in it: that they left, or that the host removed them, and when. The copy ends
 * at that moment. `undefined` for anyone still in it, and for a solo session.
 */
function getFormerMemberNotice(
  session: DrinkingSession,
  formerStatus: FormerSessionMemberStatus | undefined,
  translate: LocaleContextProps['translate'],
): string | undefined {
  if (!formerStatus) {
    return undefined;
  }
  const time = DateUtils.getLocalizedTime(session.end_time, session.timezone);
  return translate(
    formerStatus === CONST.SHARED_SESSION.MEMBER_STATUS.REMOVED
      ? 'sharedSessionAdmin.removedAt'
      : 'sharedSessionAdmin.leftAt',
    {time},
  );
}

export default getFormerMemberNotice;
