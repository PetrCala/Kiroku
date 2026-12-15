import Navigation from '@libs/Navigation/Navigation';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ROUTES from '@src/ROUTES';

/**
 * Open the page of a session in the feed: your own summary page, or a friend's
 * session as a read-only page (docs/session-feed.md, 3).
 */
function openFeedSession({isOwn, ownerID, sessionId}: SessionFeedItem): void {
  Navigation.navigate(
    isOwn
      ? ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId)
      : ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId, ownerID),
  );
}

export default openFeedSession;
