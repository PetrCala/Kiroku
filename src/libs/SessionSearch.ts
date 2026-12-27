import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import {getSessionDay} from '@libs/DrinkingSessionUtils';
import * as Localize from '@libs/Localize';
import {getSessionEntries} from '@libs/SessionEntries';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {getSessionDisplayName} from '@libs/SessionName';
import {formatDay} from '@libs/ZonedTime';
import type {DrinkingSession} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {DayStartHour} from '@src/types/onyx/Preferences';

/**
 * A session's day as people write it: the weekday, the day, the month by its
 * name and number, and the year. Languages that inflect their months get both
 * forms: "prosince" from "11. prosince" and "prosinec" on its own.
 */
const DATE_WORDS_FORMAT = 'EEEE d MMMM LLLL M yyyy';

/** What stands between words. Anything else, an emoji too, is part of one. */
const SEPARATORS = /[\s.,;:!?/\\|()[\]{}"'“”„‘’`´&+*=<>_–—-]+/;

const COMBINING_MARKS = /[\u0300-\u036f]/g;
const DIGITS_ONLY = /^\d+$/;

/**
 * The words of a text, so that two of them compare the way people expect:
 * without case, without diacritics ("vánoce" and "vanoce") and without leading
 * zeros in numbers ("05" and "5").
 */
function getWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .toLowerCase()
    .split(SEPARATORS)
    .filter(Boolean)
    .map(word => (DIGITS_ONLY.test(word) ? String(Number(word)) : word));
}

// A search runs over the whole history with each letter. Onyx hands out a new
// object when a session changes, so identity is a safe key. The day is kept
// next to it: without a timezone of its own a session is in the account's,
// which can change. So is the hour the user's day starts at: the part of the day
// in a name depends on it, also where the day doesn't.
const wordsCache = new WeakMap<
  DrinkingSession,
  {
    locale: Locale;
    day: DateString;
    dayStartHour: DayStartHour;
    words: string[];
  }
>();

/** Everything a session of the user's own can be found by. */
function getSessionWords(
  session: DrinkingSession,
  locale: Locale,
  dayStartHour: DayStartHour,
): string[] {
  const day = getSessionDay(session, dayStartHour);
  const cached = wordsCache.get(session);
  if (
    cached?.locale === locale &&
    cached.day === day &&
    cached.dayStartHour === dayStartHour
  ) {
    return cached.words;
  }
  const drinkKeys = new Set(getSessionEntries(session).map(({key}) => key));
  const words = getWords(
    [
      getSessionDisplayName(session, dayStartHour, locale),
      session.caption,
      session.note,
      ...[...drinkKeys].map(key =>
        Localize.translate(locale, findDrinkNameTranslationKey(key)),
      ),
      formatDay(day, DATE_WORDS_FORMAT, DateUtils.getDateFnsLocale(locale)),
    ]
      .filter(Boolean)
      .join(' '),
  );
  wordsCache.set(session, {locale, day, dayStartHour, words});
  return words;
}

/** Whether there's anything in the search field to search for. */
function isSearchQuery(query: string): boolean {
  return getWords(query).length > 0;
}

/**
 * The user's own sessions that a search finds, in the order they came. All the
 * words have to be in the session, in any order: "dec wine" is every December
 * session with wine. Letters match inside a word, so results come up while the
 * user is still typing it. A number has to be the whole word, or the 2 of
 * "2 december" would find all of the 2020s.
 *
 * @param dayStartHour The hour the user's day starts at.
 */
function searchSessions(
  items: SessionFeedItem[],
  query: string,
  locale: Locale,
  dayStartHour: DayStartHour,
): SessionFeedItem[] {
  const terms = getWords(query);
  return items.filter(({session}) => {
    const words = getSessionWords(session, locale, dayStartHour);
    return terms.every(term =>
      DIGITS_ONLY.test(term)
        ? words.includes(term)
        : words.some(word => word.includes(term)),
    );
  });
}

export {isSearchQuery, searchSessions};
