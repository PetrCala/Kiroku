import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {timestampToDateString} from '@libs/DataHandling';
import {getSessionDay} from '@libs/DrinkingSessionUtils';
import formatRelativeDay from '@libs/formatRelativeDay';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {getSessionDisplayName} from '@libs/SessionName';
import type {Profile} from '@src/types/onyx';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

type FeedItemDescription = {
  /** The friend's name, or "You" */
  ownerName: string;

  /** The session's own name, or the one it goes by until it has one */
  sessionName: string;

  /** Which day it was, as seen from today: "Yesterday", "3 days ago" */
  day: string;
};

/**
 * Who, what and when, for a card and for the menu that belongs to it. `today`
 * is the reader's (`useToday`), the session's day its own.
 */
function describeFeedItem(
  {isOwn, session}: SessionFeedItem,
  profile: Profile | undefined,
  today: Timestamp,
  translate: LocaleContextProps['translate'],
): FeedItemDescription {
  return {
    ownerName: isOwn ? translate('common.you') : (profile?.display_name ?? ''),
    sessionName: getSessionDisplayName(session),
    day: formatRelativeDay(
      getSessionDay(session),
      timestampToDateString(today),
      translate,
    ),
  };
}

export default describeFeedItem;
export type {FeedItemDescription};
