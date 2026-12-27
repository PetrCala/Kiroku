/** What the search in the list of your own sessions finds (docs/session-feed.md, 9). */
import DateUtils from '@libs/DateUtils';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {isSearchQuery, searchSessions} from '@libs/SessionSearch';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {DayStartHour} from '@src/types/onyx/Preferences';

const {EN, CS_CZ} = CONST.LOCALES;

const makeItem = (
  sessionId: string,
  start: string,
  session: Partial<DrinkingSession> = {},
): SessionFeedItem => ({
  ownerID: 'me',
  sessionId,
  isOwn: true,
  session: {
    type: CONST.SESSION.TYPES.LIVE,
    start_time: Date.parse(start),
    end_time: Date.parse(start) + 60 * 60 * 1000,
    timezone: 'Europe/Prague',
    ...session,
  },
});

const drinks = (...keys: string[]) =>
  ({
    schema_version: 2,
    entries: Object.fromEntries(
      keys.map((key, index) => [
        `e${index}`,
        {
          ts: 1,
          key,
          count: 1,
          source: 'phone',
          author_uid: 'me',
          target_uid: 'me',
          created_at: 1,
        },
      ]),
    ),
  }) as unknown as Partial<DrinkingSession>;

const market = makeItem('market', '2026-12-11T18:00:00Z', {
  name: 'Vánoční trhy',
  caption: 'Svařák at last 🎄',
  ...drinks('wine'),
});
const boat = makeItem('boat', '2026-07-05T18:00:00Z', {
  name: 'Boat party',
  note: 'Never again, says Kuba.',
  ...drinks('cocktail', 'wine'),
});
const oldOne = makeItem('old', '2024-12-02T18:00:00Z', {name: 'Pub quiz'});
const ALL = [market, boat, oldOne];

const find = (query: string, locale: Locale = EN) =>
  searchSessions(ALL, query, locale, 0).map(({sessionId}) => sessionId);

describe('searchSessions', () => {
  it('finds by name, caption and note', () => {
    expect(find('quiz')).toEqual(['old']);
    expect(find('last')).toEqual(['market']);
    expect(find('kuba')).toEqual(['boat']);
    expect(find('🎄')).toEqual(['market']);
  });

  it('ignores case and diacritics, both ways', () => {
    expect(find('VANOCNI')).toEqual(['market']);
    expect(find('quíz')).toEqual(['old']);
  });

  it('finds by a drink that was had, in the language of the app', () => {
    expect(find('wine')).toEqual(['market', 'boat']);
    expect(find('cocktail')).toEqual(['boat']);
    expect(find('vino', CS_CZ)).toEqual(['market', 'boat']);
  });

  it('finds by the month, the year and the day', () => {
    expect(find('december')).toEqual(['market', 'old']);
    expect(find('dec')).toEqual(['market', 'old']);
    expect(find('2024')).toEqual(['old']);
    expect(find('11 december')).toEqual(['market']);
    expect(find('11.12.2026')).toEqual(['market']);
    expect(find('05.07.')).toEqual(['boat']);
  });

  it('knows a Czech month in both its forms', () => {
    expect(find('prosinec', CS_CZ)).toEqual(['market', 'old']);
    expect(find('11. prosince', CS_CZ)).toEqual(['market']);
  });

  it('takes a number as a whole one, not as a part of the year', () => {
    expect(find('2 december')).toEqual(['old']);
    expect(find('20')).toEqual([]);
  });

  it('wants every word, in any order', () => {
    expect(find('wine december')).toEqual(['market']);
    expect(find('december cocktail')).toEqual([]);
  });

  it('goes by the day where the session took place', () => {
    const late = makeItem('late', '2026-10-31T23:30:00Z', {
      timezone: 'Europe/Prague',
    });
    expect(searchSessions([late], 'november', EN, 0)).toEqual([late]);
    expect(searchSessions([late], 'october', EN, 0)).toEqual([]);
  });

  it("follows the account's timezone for a session without its own", () => {
    const account = jest.spyOn(DateUtils, 'getAccountTimezone');
    const late = makeItem('late', '2026-10-31T23:30:00Z', {
      timezone: undefined,
    });
    account.mockReturnValue('Europe/Prague');
    expect(searchSessions([late], 'november', EN, 0)).toEqual([late]);
    account.mockReturnValue('America/New_York');
    expect(searchSessions([late], 'november', EN, 0)).toEqual([]);
    expect(searchSessions([late], 'october', EN, 0)).toEqual([late]);
    account.mockRestore();
  });

  it('finds a session by its day, as the user counts days', () => {
    // 1 November, 01:30, a Sunday
    const late = makeItem('late', '2026-11-01T00:30:00Z');
    const findAt = (query: string, dayStartHour: DayStartHour) =>
      searchSessions([late], query, EN, dayStartHour).length;
    expect(findAt('november', 0)).toBe(1);
    // The same session object: what was kept for one hour isn't used for another.
    expect(findAt('november', 6)).toBe(0);
    expect(findAt('october', 6)).toBe(1);
    expect(findAt('october', 0)).toBe(0);
    // The name goes along.
    expect(findAt('night', 1)).toBe(0);
    expect(findAt('night', 6)).toBe(1);
  });

  it('sees an edited session as it is now', () => {
    expect(find('quiz')).toEqual(['old']);
    const renamed = {
      ...oldOne,
      session: {...oldOne.session, name: 'Birthday'},
    };
    expect(searchSessions([renamed], 'quiz', EN, 0)).toEqual([]);
    expect(searchSessions([renamed], 'birthday', EN, 0)).toEqual([renamed]);
  });
});

describe('isSearchQuery', () => {
  it('needs something to search for', () => {
    expect(isSearchQuery('')).toBe(false);
    expect(isSearchQuery('  . ')).toBe(false);
    expect(isSearchQuery(' a')).toBe(true);
  });
});
