import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import getRelativeDayTier from './getRelativeDayTier';

/**
 * How long ago a day was, in words: "Today", "Yesterday", "3 days ago",
 * "2 months ago", "1 year ago". Never hours, and months and years only once a
 * full one has gone by (see `getRelativeDayTier`). Shared by the last-session
 * banner and the feed cards so the two never disagree about the same session.
 * Empty for a session with no start, which has no day (`getSessionDay`).
 */
function formatRelativeDay(
  day: DateString,
  today: DateString,
  translate: LocaleContextProps['translate'],
): string {
  if (!day) {
    return '';
  }
  const tier = getRelativeDayTier(day, today);
  switch (tier.unit) {
    case 'years':
      return translate('homeScreen.banners.lastSession.yearsAgo', {
        count: tier.count,
      });
    case 'months':
      return translate('homeScreen.banners.lastSession.monthsAgo', {
        count: tier.count,
      });
    case 'days':
      return translate('homeScreen.banners.lastSession.daysAgo', {
        count: tier.count,
      });
    case 'yesterday':
      return translate('homeScreen.banners.lastSession.yesterday');
    case 'today':
    default:
      return translate('homeScreen.banners.lastSession.today');
  }
}

export default formatRelativeDay;
