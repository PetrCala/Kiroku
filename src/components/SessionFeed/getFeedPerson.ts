import type {SessionFeedItem} from '@libs/SessionFeed';
import type {Preferences, Profile, UserDataList} from '@src/types/onyx';

/** A session in the feed with what the app knows about whose it is. */
type FeedPerson = {
  item: SessionFeedItem;

  /** The owner's profile */
  profile: Profile | undefined;

  /** The owner's preferences, never the viewer's, as on every card */
  preferences: Preferences | undefined;
};

/**
 * Whose session it is. The user's own preferences come from where they change
 * at once, a friend's with their data.
 */
function getFeedPerson(
  item: SessionFeedItem,
  userDataList: UserDataList | undefined,
  ownPreferences: Preferences | undefined,
): FeedPerson {
  const owner = userDataList?.[item.ownerID];
  return {
    item,
    profile: owner?.profile,
    preferences: item.isOwn ? ownPreferences : owner?.preferences,
  };
}

/** Whether a card would draw the same for both. */
function isSameFeedPerson(a: FeedPerson, b: FeedPerson): boolean {
  return (
    a.item.session === b.item.session &&
    a.item.sessionId === b.item.sessionId &&
    a.item.ownerID === b.item.ownerID &&
    a.profile === b.profile &&
    a.preferences === b.preferences
  );
}

export default getFeedPerson;
export {isSameFeedPerson};
export type {FeedPerson};
