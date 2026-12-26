import {getFeedItemId, isJoinedFeedItem} from '@libs/SessionFeed';
import type {FeedEntry, SessionFeedItem} from '@libs/SessionFeed';

/** What a list of feed cards needs to know about one, on Home and on a group's page. */

/** One card per person's session. */
function getFeedItemKey({ownerID, sessionId}: SessionFeedItem): string {
  return getFeedItemId(ownerID, sessionId);
}

/** Cards with a photo are twice as tall, so the two are recycled apart. */
function getFeedCardType({session}: SessionFeedItem): string {
  return session.photos ? 'photo' : 'plain';
}

/**
 * The same for an entry of the feed. A joint card is made of other parts than an
 * ordinary one, so neither is ever recycled as the other.
 */
function getFeedEntryType(entry: FeedEntry): string {
  if (!isJoinedFeedItem(entry)) {
    return getFeedCardType(entry);
  }
  return entry.parts.some(({session}) => session.photos)
    ? 'joined-photo'
    : 'joined-plain';
}

export {getFeedCardType, getFeedEntryType, getFeedItemKey};
