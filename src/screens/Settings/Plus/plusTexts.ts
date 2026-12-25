import type {Locale as DateFnsLocale} from 'date-fns';
import {dayAndMonth} from '@libs/dateLabels';
import {isGift} from '@libs/Plus/entitlement';
import type {PlusState} from '@libs/Plus/entitlement';
import {getOwnStore} from '@libs/Plus/ownStore';
import type {PlusStore} from '@libs/Plus/ownStore';
import type {PlusOffering, PlusPeriod} from '@libs/Plus/store';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';

type Translate = LocaleContextProps['translate'];

const DAY = 24 * 60 * 60 * 1000;
/** From here on a date says its year too: "8 January" alone reads as the next one. */
const FAR_AWAY = 300 * DAY;

/**
 * The store to name and to open for somebody's subscription. `undefined` for a
 * gift. One the app has no name for, like the pretend store of the lab, goes by
 * the phone's own.
 */
function getPlusStore(state: Pick<PlusState, 'store'>): PlusStore | undefined {
  if (isGift(state)) {
    return undefined;
  }
  if (state.store === 'PLAY_STORE' || state.store === 'APP_STORE') {
    return state.store;
  }
  return getOwnStore() ?? 'APP_STORE';
}

function getStoreName(store: PlusStore, translate: Translate): string {
  return translate(
    store === 'PLAY_STORE' ? 'plus.googlePlay' : 'plus.appStore',
  );
}

/** "8 January", and with the year when it's a long way off. */
function formatPlusDate(
  time: Timestamp,
  now: Timestamp,
  locale: DateFnsLocale,
): string {
  return dayAndMonth(new Date(time), locale, Math.abs(time - now) > FAR_AWAY);
}

const DAYS_IN = {day: 1, week: 7} as const;
const MONTHS_IN = {month: 1, year: 12} as const;

/** "14 days", for the free time at the start. */
function formatTrial({unit, count}: PlusPeriod, translate: Translate): string {
  if (unit === 'day' || unit === 'week') {
    return translate('plus.page.trialDays', {count: count * DAYS_IN[unit]});
  }
  return translate('plus.page.trialMonths', {count: count * MONTHS_IN[unit]});
}

/** When the free time at the start is over, if it starts at `now`. */
function getTrialEnd({unit, count}: PlusPeriod, now: Timestamp): Timestamp {
  if (unit === 'day' || unit === 'week') {
    return now + count * DAYS_IN[unit] * DAY;
  }
  const end = new Date(now);
  return end.setMonth(end.getMonth() + count * MONTHS_IN[unit]);
}

/** Whether it's paid every month, which is what the page says about the price. */
function isMonthly({period}: PlusOffering): boolean {
  return period.unit === 'month' && period.count === 1;
}

export {
  formatPlusDate,
  formatTrial,
  getPlusStore,
  getStoreName,
  getTrialEnd,
  isMonthly,
};
