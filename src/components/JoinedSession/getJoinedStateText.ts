import type {LocaleContextProps} from '@components/LocaleContextProvider';
import DateUtils from '@libs/DateUtils';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

type JoinedState = {
  /** Whether they're still out */
  isLive: boolean;

  /** When they ended theirs, if that is known */
  endedAt?: Timestamp;

  /** When it was like that, once that has to be said. `null` if nobody knows. */
  statedAsOf?: Timestamp | null;
};

/**
 * Where somebody in a link stands: "Live", "Ended at 21:10", or "as of 21:40" for
 * somebody who was still out when the device last heard. Nothing if nobody knows
 * when that was.
 */
function getJoinedStateText(
  {isLive, endedAt, statedAsOf}: JoinedState,
  translate: LocaleContextProps['translate'],
): string {
  if (!isLive) {
    return endedAt === undefined
      ? ''
      : translate('joinedSession.people.endedAt', {
          time: DateUtils.getLocalizedTime(endedAt),
        });
  }
  if (statedAsOf === null) {
    return '';
  }
  return statedAsOf === undefined
    ? translate('homeScreen.feed.live')
    : translate('joinedSession.people.asOf', {
        time: DateUtils.getLocalizedTime(statedAsOf),
      });
}

export default getJoinedStateText;
export type {JoinedState};
