import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Open the profile of somebody whose session is in the feed, or the user's own
 * (docs/session-feed.md, 8.3).
 */
function openFeedProfile(userID: UserID): void {
  Navigation.navigate(ROUTES.PROFILE.getRoute(userID));
}

export default openFeedProfile;
