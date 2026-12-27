import {translate} from '@libs/Localize';
import type {TranslationPaths} from '@src/languages/types';
import getNotificationDefinition, {
  NOTIFICATION_DEFINITIONS,
} from '@libs/NotificationCenter/definitions';
import getRecordRoute from '@libs/NotificationCenter/getRecordRoute';
import type {NotificationTextContext} from '@libs/NotificationCenter/types';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, NotificationRecord} from '@src/types/onyx';

const {TYPE} = CONST.NOTIFICATIONS;
const {EN, CS_CZ} = CONST.LOCALES;

const context = (
  preferredLocale: NotificationTextContext['preferredLocale'],
  dayStartHour: NotificationTextContext['dayStartHour'] = 0,
): NotificationTextContext => ({
  translate: ((path: TranslationPaths, ...args: never[]) =>
    translate(
      preferredLocale,
      path,
      ...args,
    )) as NotificationTextContext['translate'],
  preferredLocale,
  timezone: 'Europe/Prague',
  dayStartHour,
  groups: undefined,
});

/** A record with everything the server puts into one. */
const full = (type: string): NotificationRecord => ({
  id: 'n1',
  type,
  created_at: 1,
  actor_id: 'ann',
  params: {
    sessionId: 's1',
    sessionName: 'Quiz',
    groupId: 'g1',
    groupName: 'Pivaři',
    role: 'admin',
  },
  text: {en: 'News', cs: 'Novinky'},
});

const getText = (
  record: NotificationRecord,
  locale: typeof EN | typeof CS_CZ,
  dayStartHour?: NotificationTextContext['dayStartHour'],
) =>
  getNotificationDefinition(record.type)?.getText(
    record,
    context(locale, dayStartHour),
  );

describe('the definitions', () => {
  it.each(Object.values(TYPE))(
    '%s waits for an answer or says something in both languages',
    type => {
      const definition = NOTIFICATION_DEFINITIONS[type];
      if (definition.isWaiting) {
        return;
      }
      const english = getText(full(type), EN);
      const czech = getText(full(type), CS_CZ);
      expect(english).toBeTruthy();
      expect(czech).toBeTruthy();
      expect(english).not.toBe(czech);
    },
  );

  it('skips a type it does not know', () => {
    expect(getNotificationDefinition('from_the_future')).toBeUndefined();
    expect(getNotificationDefinition('toString')).toBeUndefined();
  });

  it('gives an announcement without Czech its English', () => {
    const record = {...full(TYPE.ANNOUNCEMENT), text: {en: 'News'}};
    expect(getText(record, CS_CZ)).toBe('News');
  });

  describe('a session closed for the user', () => {
    // A Friday, 23:30 in Prague.
    const startTime = new Date('2026-12-18T23:30:00+01:00').getTime();
    const closed = (params: NotificationRecord['params']) => ({
      ...full(TYPE.SESSION_AUTO_CLOSED),
      params,
    });

    it('is called by its own name', () => {
      const record = closed({sessionId: 's1', sessionName: 'Quiz'});
      expect(getText(record, EN)).toContain('Quiz');
    });

    it('goes by its default one without it, night and all', () => {
      const record = closed({
        sessionId: 's1',
        startTime: String(startTime),
        timezone: 'Europe/Prague',
      });
      expect(getText(record, EN)).toContain('Friday night');
      expect(getText(record, CS_CZ)).toContain('Páteční');
    });

    it("goes by the hour the reader's day starts at", () => {
      // Saturday, 07:00 in Prague
      const record = closed({
        sessionId: 's1',
        startTime: String(new Date('2026-12-19T07:00:00+01:00').getTime()),
        timezone: 'Europe/Prague',
      });
      expect(getText(record, EN)).toContain('Saturday morning');
      expect(getText(record, EN, 8)).toContain('Friday night');
    });

    it('has no row without either', () => {
      expect(getText(closed({sessionId: 's1'}), EN)).toBeUndefined();
      expect(getText(closed({startTime: 'soon'}), EN)).toBeUndefined();
    });
  });
});

describe('getRecordRoute', () => {
  const session: DrinkingSession = {start_time: 1, type: 'live'};

  it("opens the person's profile, or the session", () => {
    const profile = ROUTES.PROFILE.getRoute('ann');
    expect(getRecordRoute(full(TYPE.FRIEND_REQUEST_ACCEPTED))).toBe(profile);
    expect(getRecordRoute(full(TYPE.FRIEND_VIA_INVITE_LINK))).toBe(profile);
    expect(getRecordRoute(full(TYPE.SESSION_AUTO_CLOSED), {s1: session})).toBe(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute('s1'),
    );
  });

  it('opens nothing for a session that is not there', () => {
    // Nor what the record itself says.
    const record = {...full(TYPE.SESSION_AUTO_CLOSED), path: 'statistics'};
    expect(getRecordRoute(record)).toBeUndefined();
    expect(getRecordRoute(record, {s2: session})).toBeUndefined();
  });

  it("falls back to the record's own path", () => {
    const record = {...full(TYPE.ANNOUNCEMENT), path: 'statistics'};
    expect(getRecordRoute(record)).toBe('statistics');
  });

  it.each([
    undefined,
    '',
    'https://example.com/profile/ann',
    '//example.com',
    '/statistics',
    '../statistics',
  ])('opens nothing for the path %s', path => {
    expect(getRecordRoute({...full(TYPE.ANNOUNCEMENT), path})).toBeUndefined();
  });
});
