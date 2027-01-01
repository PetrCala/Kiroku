import * as ProductEvents from '@libs/ProductEvents';
import type {DrinkingSession, SessionOpenedFrom} from '@src/types/onyx';

/**
 * A session that is being made, with what made it (docs/home-day-menu.md, 3).
 * Without the person's yes it comes back as it is, without even the key. Every
 * new session goes through here and no other one does: the word is about how the
 * session was made, so it never changes.
 */
function withOpenedFrom<TSession extends Pick<DrinkingSession, 'start_time'>>(
  session: TSession,
  openedFrom: SessionOpenedFrom,
): TSession & {opened_from?: SessionOpenedFrom} {
  return ProductEvents.mayRecordUsage()
    ? {...session, opened_from: openedFrom}
    : session;
}

export default withOpenedFrom;
