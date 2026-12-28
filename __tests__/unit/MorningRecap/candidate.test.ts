import {getRecapCandidate} from '@libs/MorningRecap';
import {getSessionEntries} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {DrinkingSession, RecapDraft, SessionEntry} from '@src/types/onyx';
import {
  buildNight,
  readTime,
  SAMPLE_NIGHTS,
} from '../../utils/morningRecapNights';
import type {NightOptions, SampleNight} from '../../utils/morningRecapNights';

const MINUTE = 60 * 1000;

function opens({sessions, now}: SampleNight): boolean {
  return !!getRecapCandidate(sessions, now, undefined, undefined);
}

function opensFor(options: NightOptions): boolean {
  return opens(buildNight(options));
}

function getDraft(sessionId: string, added: string[] = []): RecapDraft {
  return {
    sessionId,
    added: added.map(id => ({
      id,
      key: 'beer',
      question: {type: 'after', from: 0},
    })),
    takenBack: [],
    step: 1,
  };
}

describe('nights it opens on', () => {
  it.each(Object.entries(SAMPLE_NIGHTS))(
    'the sample night %s',
    (_name, night) => {
      const candidate = getRecapCandidate(
        night.sessions,
        night.now,
        undefined,
        undefined,
      );
      expect(candidate?.id).toBe(night.sessionId);
    },
  );

  it.each<[string, NightOptions, boolean]>([
    [
      '23:00 to 03:30, at 08:00',
      {drinks: ['23:00 beer', '03:30 beer'], now: '2026-12-26 08:00'},
      true,
    ],
    [
      '21:00 to 05:10, at 09:00: under four hours',
      {drinks: ['21:00 beer', '05:10 beer'], now: '2026-12-26 09:00'},
      false,
    ],
    [
      '21:00 to 05:10, at 09:30',
      {drinks: ['21:00 beer', '05:10 beer'], now: '2026-12-26 09:30'},
      true,
    ],
    [
      '20:00 to 23:00, the next evening',
      {drinks: ['20:00 beer', '23:00 beer'], now: '2026-12-26 22:00'},
      true,
    ],
    [
      '20:00 to 23:00, at 05:00 a day later: 30 hours',
      {drinks: ['20:00 beer', '23:00 beer'], now: '2026-12-27 05:00'},
      true,
    ],
    [
      '20:00 to 23:00, a minute after that',
      {drinks: ['20:00 beer', '23:00 beer'], now: '2026-12-27 05:01'},
      false,
    ],
    [
      'an afternoon, 11:00 to 15:00, the same evening',
      {
        drinks: ['2026-12-25 11:00 beer', '15:00 beer'],
        now: '2026-12-25 20:00',
      },
      false,
    ],
    [
      'the same afternoon, the next morning',
      {
        drinks: ['2026-12-25 11:00 beer', '15:00 beer'],
        now: '2026-12-26 08:00',
      },
      true,
    ],
    [
      '01:00 to 02:30, at 06:30 the same date',
      {drinks: ['01:00 beer', '02:30 beer'], now: '2026-12-26 06:30'},
      true,
    ],
    [
      'the same, a minute before 06:00',
      {drinks: ['01:00 beer', '01:30 beer'], now: '2026-12-26 05:59'},
      false,
    ],
    [
      'the same, at 06:00',
      {drinks: ['01:00 beer', '01:30 beer'], now: '2026-12-26 06:00'},
      true,
    ],
    [
      '22:00 to 07:00, at noon',
      {drinks: ['22:00 beer', '07:00 beer'], now: '2026-12-26 12:00'},
      true,
    ],
    [
      'a session that started at 06:00 sharp, that evening',
      {
        drinks: ['2026-12-25 06:00 beer', '2026-12-25 09:00 beer'],
        now: '2026-12-25 18:00',
      },
      false,
    ],
    [
      'forgotten for three days, never closed',
      {drinks: ['20:00 beer', '23:00 beer'], now: '2026-12-28 10:00'},
      false,
    ],
    [
      'used again the next night',
      {
        drinks: ['20:00 beer', '2026-12-26 20:00 beer'],
        now: '2026-12-27 09:00',
      },
      false,
    ],
    [
      'a festival, 12:00 to 05:00',
      {
        drinks: ['2026-12-25 12:00 beer', '05:00 beer'],
        now: '2026-12-26 10:00',
      },
      false,
    ],
    [
      'exactly 16 hours',
      {
        drinks: ['2026-12-25 12:00 beer', '04:00 beer'],
        now: '2026-12-26 10:00',
      },
      true,
    ],
  ])('%s', (_name, options, expected) => {
    expect(opensFor(options)).toBe(expected);
  });
});

describe('a night typed in the next morning', () => {
  const now = '2026-12-26 09:10';
  const later = '2026-12-27 08:00';

  it('is left out, the same day and the day after', () => {
    const drinks = [
      '2026-12-26 09:00 beer',
      '2026-12-26 09:00 beer',
      '2026-12-26 09:01 wine',
    ];
    expect(opensFor({drinks, now: '2026-12-26 14:00'})).toBe(false);
    expect(opensFor({drinks, now: later})).toBe(false);
  });

  it('counts from 06:00 to before noon', () => {
    const at = (time: string) =>
      opensFor({drinks: [`2026-12-26 ${time} beer`], now: later});
    expect(at('05:59')).toBe(true);
    expect(at('06:00')).toBe(false);
    expect(at('11:59')).toBe(false);
    expect(at('12:00')).toBe(true);
  });

  it('is not one with a drink of the night in it', () => {
    expect(
      opensFor({
        drinks: [
          '23:00 beer',
          '2026-12-26 09:00 beer',
          '2026-12-26 09:01 beer',
        ],
        now: '2026-12-26 14:00',
      }),
    ).toBe(true);
  });

  it('goes by where the session took place, not by the phone', () => {
    // 09:00 in Prague is 03:00 in New York.
    expect(
      opensFor({
        drinks: ['2026-12-26 09:00 beer'],
        now: later,
        deviceTimezone: 'America/New_York',
      }),
    ).toBe(false);
  });

  it('typed in at once in the evening is a night', () => {
    const {sessions} = SAMPLE_NIGHTS.typedInAtOnce;
    expect(
      getRecapCandidate(
        sessions,
        buildNight({drinks: ['20:00 beer'], now}).now,
        undefined,
        undefined,
      ),
    ).toBeDefined();
  });
});

describe('sessions it leaves alone', () => {
  const drinks = ['20:00 beer', '21:00 beer'];

  it.each<[string, Partial<DrinkingSession>]>([
    ['one that was ended', {ongoing: false}],
    ['one the server closed', {ongoing: false, auto_closed: true}],
    ['one entered afterwards', {type: CONST.SESSION.TYPES.EDIT}],
    ['a shared one', {shared: true}],
    ['one joined with others', {joined_id: 'link'}],
    ['one with nothing logged', {entries: undefined}],
  ])('%s', (_name, session) => {
    expect(opensFor({drinks, session})).toBe(false);
  });

  it.each<[string, Partial<SessionEntry>]>([
    ['a drink from their round', {round_id: 'round', poured_by: 'friend'}],
    [
      'a drink from a round for them',
      {round_id: 'round', round_targets: {their_drink: 'friend'}},
    ],
  ])('one that has left the others, with %s', (_name, round) => {
    const {night, sessions, ...rest} = buildNight({drinks});
    const [[id, entry]] = Object.entries(night.entries ?? {});
    // A round reaches the stored copy first.
    const stored = {
      ...night,
      entries: {...night.entries, [id]: {...entry, ...round}},
    };
    expect(opens({...rest, night, sessions})).toBe(true);
    expect(
      opens({
        ...rest,
        night,
        sessions: {...sessions, stored: {[rest.sessionId]: stored}},
      }),
    ).toBe(false);
  });

  it('one in the old format', () => {
    const night = buildNight({drinks});
    const session: DrinkingSession = {
      ...night.night,
      entries: undefined,
      schema_version: undefined,
      drinks: Object.fromEntries(
        Object.values(night.night.entries ?? {}).map(({ts}) => [ts, {beer: 1}]),
      ),
    };
    expect(getSessionEntries(session)).toHaveLength(2);
    expect(
      opens({
        ...night,
        sessions: {stored: {[night.sessionId]: session}, live: session},
      }),
    ).toBe(false);
  });

  it('one with every drink removed', () => {
    const night = buildNight({drinks});
    const entries = Object.fromEntries(
      Object.entries(night.night.entries ?? {}).map(([id, entry]) => [
        id,
        {...entry, deleted: true as const},
      ]),
    );
    expect(opensFor({drinks, session: {entries}})).toBe(false);
  });

  it('one that is done', () => {
    const {sessionId, sessions, now} = SAMPLE_NIGHTS.fiveDrinks;
    expect(
      getRecapCandidate(sessions, now, {[sessionId]: now.time}, undefined),
    ).toBeUndefined();
    expect(
      getRecapCandidate(sessions, now, {other: now.time}, undefined),
    ).toBeDefined();
  });

  it('one only a single copy has as running', () => {
    const {sessionId, sessions, now, night} = SAMPLE_NIGHTS.fiveDrinks;
    const ended = {...night, ongoing: false};
    const candidateOf = (changed: Partial<typeof sessions>) =>
      getRecapCandidate({...sessions, ...changed}, now, undefined, undefined);
    expect(candidateOf({stored: {[sessionId]: ended}})).toBeUndefined();
    expect(candidateOf({live: ended})).toBeUndefined();
    expect(candidateOf({live: undefined})).toBeUndefined();
    expect(candidateOf({live: {...night, id: 'another'}})).toBeUndefined();
    expect(candidateOf({stored: undefined})).toBeUndefined();
  });
});

describe('the most recent session', () => {
  const {sessionId, sessions, now, night} = SAMPLE_NIGHTS.fiveDrinks;

  function withOther(other: Partial<DrinkingSession>): string | undefined {
    const stored = {
      ...sessions.stored,
      other: {...night, id: undefined, ongoing: false, ...other},
    };
    return getRecapCandidate({...sessions, stored}, now, undefined, undefined)
      ?.id;
  }

  it('is the one with the newest start', () => {
    expect(withOther({start_time: night.start_time - MINUTE})).toBe(sessionId);
    expect(withOther({start_time: night.start_time + MINUTE})).toBeUndefined();
  });

  it('is not one in the future', () => {
    expect(withOther({start_time: now.time + MINUTE})).toBe(sessionId);
  });

  it('is not one whose record came without a start', () => {
    expect(withOther({start_time: undefined, ongoing: true})).toBe(sessionId);
  });

  it('that is running opens nothing while only the live copy knows it', () => {
    const live = {...night, id: 'new', start_time: now.time - MINUTE};
    expect(
      getRecapCandidate({...sessions, live}, now, undefined, undefined),
    ).toBeUndefined();
  });

  it('goes by a start that was moved on this device', () => {
    // Moved to 07:00 this morning, so the next 06:00 is almost a day away. The
    // stored copy still has the old start: the server hasn't answered yet.
    const start = readTime('07:00', '2026-12-25', 'Europe/Prague');
    expect(start).toBeLessThan(now.time);
    const live = {...night, start_time: start};
    expect(
      getRecapCandidate({...sessions, live}, now, undefined, undefined),
    ).toBeUndefined();
  });
});

describe('the drinks of both copies', () => {
  const drinks = ['20:00 beer', '21:00 beer'];

  it('count for the last drink, wherever it was logged', () => {
    const late = buildNight({
      drinks: [...drinks, '07:00 beer'],
      now: '2026-12-26 09:00',
    });
    const early = buildNight({drinks, now: '2026-12-26 09:00'});
    expect(opens(early)).toBe(true);
    expect(
      opens({
        ...early,
        sessions: {...early.sessions, stored: late.sessions.stored},
      }),
    ).toBe(false);
    expect(
      opens({
        ...early,
        sessions: {...early.sessions, live: late.sessions.live},
      }),
    ).toBe(false);
  });
});

describe('where the phone is', () => {
  const night: NightOptions = {
    drinks: ['20:00 beer', '23:00 beer'],
    deviceTimezone: 'America/New_York',
  };

  it('decides when 06:00 has passed', () => {
    // 11:59 and 12:00 in Prague are 05:59 and 06:00 in New York.
    expect(opensFor({...night, now: '2026-12-26 11:59'})).toBe(false);
    expect(opensFor({...night, now: '2026-12-26 12:00'})).toBe(true);
  });

  it('works east of the session too', () => {
    // 06:00 in Tokyo is 22:00 in Prague the evening before, when the four
    // hours haven't passed. 03:00 in Prague is 11:00 in Tokyo.
    const tokyo: NightOptions = {...night, deviceTimezone: 'Asia/Tokyo'};
    expect(opensFor({...tokyo, now: '2026-12-26 02:59'})).toBe(false);
    expect(opensFor({...tokyo, now: '2026-12-26 03:00'})).toBe(true);
  });
});

describe('nights the clocks change', () => {
  it('forward: 06:00 is an hour sooner', () => {
    // Sunday 29 March 2026: 02:00 becomes 03:00 in Prague.
    const night: NightOptions = {
      day: '2026-03-28',
      drinks: ['22:00 beer', '23:30 beer'],
    };
    expect(opensFor({...night, now: '2026-03-29 05:59'})).toBe(false);
    expect(opensFor({...night, now: '2026-03-29 06:00'})).toBe(true);
  });

  it('back: 06:00 is an hour later', () => {
    // Sunday 25 October 2026: 03:00 becomes 02:00 in Prague.
    const night: NightOptions = {
      day: '2026-10-24',
      drinks: ['22:00 beer', '23:30 beer'],
    };
    expect(opensFor({...night, now: '2026-10-25 05:59'})).toBe(false);
    expect(opensFor({...night, now: '2026-10-25 06:00'})).toBe(true);
  });

  it('count hours that passed, not hours on the clock', () => {
    // Four hours after 01:30 the clock says 06:30 in March.
    const drinks = ['23:00 beer', '01:30 beer'];
    expect(opensFor({day: '2026-03-28', drinks, now: '2026-03-29 06:29'})).toBe(
      false,
    );
    expect(opensFor({day: '2026-03-28', drinks, now: '2026-03-29 06:30'})).toBe(
      true,
    );
    // 30 hours after 01:00 it says 06:00 in October, not 07:00.
    const twoNightsAgo = {
      day: '2026-10-23',
      drinks: ['22:00 beer', '01:00 beer'],
    };
    expect(opensFor({...twoNightsAgo, now: '2026-10-25 06:00'})).toBe(true);
    expect(opensFor({...twoNightsAgo, now: '2026-10-25 06:01'})).toBe(false);
  });

  it('a day that starts at 01:00', () => {
    // Santiago, Sunday 6 September 2026: midnight becomes 01:00.
    const night: NightOptions = {
      day: '2026-09-05',
      drinks: ['21:00 beer', '23:30 beer'],
      timezone: 'America/Santiago',
    };
    expect(opensFor({...night, now: '2026-09-06 05:59'})).toBe(false);
    expect(opensFor({...night, now: '2026-09-06 06:00'})).toBe(true);
  });
});

describe('a recap the user was in the middle of', () => {
  const old = buildNight({
    drinks: ['20:00 beer', '23:00 beer'],
    now: '2027-01-02 10:00',
  });

  it('goes on however old the last drink is', () => {
    expect(opens(old)).toBe(false);
    expect(
      getRecapCandidate(
        old.sessions,
        old.now,
        undefined,
        getDraft(old.sessionId, ['added']),
      )?.id,
    ).toBe(old.sessionId);
  });

  it('does not go on over somebody who is drinking on in the same session', () => {
    const nightWithDrinkAt = (time: string) =>
      buildNight({
        drinks: ['20:00 beer', `2026-12-26 ${time} beer`],
        now: '2026-12-26 21:10',
      });
    const goesOn = ({sessions, now, sessionId}: SampleNight) =>
      !!getRecapCandidate(
        sessions,
        now,
        undefined,
        getDraft(sessionId, ['added']),
      );

    expect(goesOn(nightWithDrinkAt('21:00'))).toBe(false);
    expect(goesOn(nightWithDrinkAt('17:11'))).toBe(false);
    // Four hours later they have stopped. The rule alone would say no: it's 21
    // hours from the first drink to the last.
    expect(goesOn(nightWithDrinkAt('17:10'))).toBe(true);
    expect(opens(nightWithDrinkAt('17:10'))).toBe(false);
  });

  it('goes by the logged drinks alone, not by its own', () => {
    // The recap's own drink can be as late as three hours after the last one.
    const night = buildNight({
      drinks: ['23:00 beer', '04:00 beer', '06:30 beer'],
      now: '2026-12-26 09:12',
    });
    const [, , own] = Object.keys(night.night.entries ?? {});
    expect(opens(night)).toBe(false);
    expect(
      getRecapCandidate(
        night.sessions,
        night.now,
        undefined,
        getDraft(night.sessionId, [own]),
      )?.id,
    ).toBe(night.sessionId);
  });

  it('that was only opened leaves it to the rule', () => {
    // Opened on Saturday morning and left there. In the evening the same
    // session goes on, and the last drink is ten minutes old.
    const evening = buildNight({
      drinks: ['20:00 beer', '2026-12-26 21:00 beer'],
      now: '2026-12-26 21:10',
    });
    expect(
      getRecapCandidate(
        evening.sessions,
        evening.now,
        undefined,
        getDraft(evening.sessionId),
      ),
    ).toBeUndefined();

    const {sessions, now, sessionId} = SAMPLE_NIGHTS.fiveDrinks;
    expect(
      getRecapCandidate(sessions, now, undefined, getDraft(sessionId))?.id,
    ).toBe(sessionId);
  });

  it('comes before a newer session', () => {
    const newer = {...old.night, id: undefined, start_time: old.now.time - 1};
    const stored = {...old.sessions.stored, newer: {...newer, ongoing: false}};
    expect(
      getRecapCandidate(
        {...old.sessions, stored},
        old.now,
        undefined,
        getDraft(old.sessionId, ['added']),
      )?.id,
    ).toBe(old.sessionId);
  });

  it('is over with its session, and once it is done', () => {
    const draft = getDraft(old.sessionId, ['added']);
    const stored = {[old.sessionId]: {...old.night, ongoing: false}};
    expect(
      getRecapCandidate({...old.sessions, stored}, old.now, undefined, draft),
    ).toBeUndefined();
    expect(
      getRecapCandidate(old.sessions, old.now, {[old.sessionId]: 1}, draft),
    ).toBeUndefined();
  });

  it('needs a logged drink besides its own', () => {
    const ids = Object.keys(old.night.entries ?? {});
    expect(
      getRecapCandidate(
        old.sessions,
        old.now,
        undefined,
        getDraft(old.sessionId, ids),
      ),
    ).toBeUndefined();
    // Also where the rule would open it.
    const {sessions, now, sessionId, night} = SAMPLE_NIGHTS.fiveDrinks;
    expect(
      getRecapCandidate(
        sessions,
        now,
        undefined,
        getDraft(sessionId, Object.keys(night.entries ?? {})),
      ),
    ).toBeUndefined();
  });

  it('leaves the rule to other sessions alone', () => {
    const {sessions, now, sessionId} = SAMPLE_NIGHTS.fiveDrinks;
    expect(
      getRecapCandidate(
        sessions,
        now,
        undefined,
        getDraft('another', ['added']),
      )?.id,
    ).toBe(sessionId);
  });
});

it('reads the sample times the way the tests write them', () => {
  expect(readTime('09:12', '2026-12-25', 'Europe/Prague')).toBe(
    Date.parse('2026-12-26T08:12:00Z'),
  );
});
