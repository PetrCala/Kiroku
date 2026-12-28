import type {Timestamp, UserID} from './OnyxCommon';
import type {FeedItemId} from './SessionFeed';

/**
 * The sessions whose replay has started on this device, for each of its
 * signed-in users, and when (docs/session-replay.md, 3). A session is named the
 * way the feed names its items, so a friend's and your own never collide. Kept
 * on the device only.
 */
type SessionReplayPlayed = Record<UserID, Record<FeedItemId, Timestamp>>;

export default SessionReplayPlayed;
