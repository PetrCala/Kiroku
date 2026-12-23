import {getFeedItemId} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';

/** What a list of feed cards needs to know about one, on Home and on a group's page. */

/** One card per person's session. */
function getFeedItemKey({ownerID, sessionId}: SessionFeedItem): string {
  return getFeedItemId(ownerID, sessionId);
}

/** Cards with a photo are twice as tall, so the two are recycled apart. */
function getFeedCardType({session}: SessionFeedItem): string {
  return session.photos ? 'photo' : 'plain';
}

export {getFeedCardType, getFeedItemKey};
