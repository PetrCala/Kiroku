import {format} from 'date-fns';
import {formatInTimeZone} from 'date-fns-tz';
import Navigation from '@libs/Navigation/Navigation';
import type {SessionFeedItem} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DateString} from '@src/types/onyx/OnyxCommon';

/**
 * Open the page of a session in the feed. A friend's session has none of its
 * own yet, so it opens the day it was on in their calendar, which shows the same
 * drinks.
 */
function openFeedSession({
  isOwn,
  ownerID,
  sessionId,
  session: {start_time: startTime, timezone},
}: SessionFeedItem): void {
  if (isOwn) {
    Navigation.navigate(ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId));
    return;
  }
  const date = timezone
    ? formatInTimeZone(startTime, timezone, CONST.DATE.FNS_FORMAT_STRING)
    : format(startTime, CONST.DATE.FNS_FORMAT_STRING);
  Navigation.navigate(
    ROUTES.DAY_OVERVIEW.getRoute(ownerID, date as DateString),
  );
}

export default openFeedSession;
