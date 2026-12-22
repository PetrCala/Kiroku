import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {formatRelativeDay} from '@libs/formatRelativeDay';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {getSessionDisplayName} from '@libs/SessionName';
import type {Profile} from '@src/types/onyx';

type FeedItemDescription = {
  /** The friend's name, or "You" */
  ownerName: string;

  /** The session's own name, or the one it goes by until it has one */
  sessionName: string;

  /** Which day it was, as seen from now: "Yesterday", "3 days ago" */
  day: string;
};

/** Who, what and when, for a card and for the menu that belongs to it. */
function describeFeedItem(
  {isOwn, session}: SessionFeedItem,
  profile: Profile | undefined,
  now: number,
  translate: LocaleContextProps['translate'],
): FeedItemDescription {
  return {
    ownerName: isOwn ? translate('common.you') : (profile?.display_name ?? ''),
    sessionName: getSessionDisplayName(session),
    day: formatRelativeDay(session.start_time, new Date(now), translate),
  };
}

export default describeFeedItem;
export type {FeedItemDescription};
