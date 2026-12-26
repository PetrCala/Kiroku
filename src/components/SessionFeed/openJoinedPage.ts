import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';
import type {JoinedSessionId} from '@src/types/onyx';

/** Open the page with everybody's session of a joint card. */
function openJoinedPage(joinedID: JoinedSessionId): void {
  Navigation.navigate(ROUTES.JOINED_SESSION.getRoute(joinedID));
}

export default openJoinedPage;
