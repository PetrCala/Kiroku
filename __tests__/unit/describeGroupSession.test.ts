/** What a group's page says about a session that's on, and whom it names. */
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import describeGroupSession from '@components/Groups/describeGroupSession';
import DateUtils from '@libs/DateUtils';
import CONST from '@src/CONST';
import type {GroupSession} from '@src/types/onyx';
import type {DayStartHour} from '@src/types/onyx/Preferences';
import {
  ADAM,
  buildGroup,
  buildGroupSession,
  KUBA,
  ME,
  TERKA,
} from '../utils/groupFixtures';
import translateEn from '../utils/translateEn';

const PRAGUE = 'Europe/Prague';
const START = Date.UTC(2026, 11, 22, 17, 47);
const SINCE = `since ${DateUtils.getLocalizedTime(START, PRAGUE)}`;

function describeIt(
  overrides: Partial<GroupSession>,
  friends = [KUBA, TERKA],
  names: Record<string, string> = {},
  dayStartHour: DayStartHour = 0,
) {
  const group = buildGroup();
  return describeGroupSession({
    session: {
      ...buildGroupSession({start_time: START, ...overrides}),
      sessionId: 's1',
    },
    group: {
      ...group,
      member_profiles: {
        ...group.member_profiles,
        ...Object.fromEntries(
          Object.entries(names).map(([userID, name]) => [
            userID,
            {display_name: name},
          ]),
        ),
      },
    },
    userID: ME,
    friends: Object.fromEntries(friends.map(friendID => [friendID, true])),
    timezone: PRAGUE,
    dayStartHour,
    locale: CONST.LOCALES.DEFAULT,
    translate: translateEn as LocaleContextProps['translate'],
  });
}

describe('describeGroupSession', () => {
  it('names the host and friends, and counts the rest', () => {
    const {host, detail} = describeIt({
      member_ids: [KUBA, TERKA],
      other_count: 2,
    });
    expect(host).toBe('Hosted by Kuba');
    expect(detail).toBe(`${SINCE} · Kuba, Terka and 2 more`);
  });

  it('names one when two are long, and keeps the count', () => {
    const names = {[KUBA]: 'Maxmilián Štěpánek', [TERKA]: 'Kateřina Nováková'};
    const inIt = {member_ids: [KUBA, TERKA]};
    expect(describeIt({...inIt, other_count: 2}, undefined, names).detail).toBe(
      `${SINCE} · Maxmilián Štěpánek and 3 more`,
    );
    expect(describeIt(inIt, undefined, names).detail).toBe(
      `${SINCE} · Maxmilián Štěpánek and 1 more`,
    );
    // The user is one of the two.
    expect(
      describeIt({...inIt, is_member: true}, undefined, {
        ...names,
        [KUBA]: 'Maxmilián Štěpánek z Podolí',
      }).detail,
    ).toBe(`${SINCE} · You and 2 more`);
  });

  it('cuts a name that is too long by itself, never the count', () => {
    const {detail} = describeIt({member_ids: [KUBA], other_count: 2}, [KUBA], {
      [KUBA]: 'K'.repeat(60),
    });
    expect(detail).toMatch(/ · K+… and 2 more$/);
    expect(detail.length).toBeLessThan(60);
  });

  it('counts somebody the user has unfriended since the last read', () => {
    expect(
      describeIt({member_ids: [KUBA, TERKA], other_count: 1}, [KUBA]).detail,
    ).toBe(`${SINCE} · Kuba and 2 more`);
  });

  it("names a host who isn't a friend: joining goes through them", () => {
    const {host, detail} = describeIt({
      host_id: ADAM,
      member_ids: [ADAM, TERKA],
    });
    expect(host).toBe('Hosted by Adam');
    expect(detail).toBe(`${SINCE} · Adam, Terka`);
  });

  it('puts the user first when they are in it, and counts them once', () => {
    const inIt = {is_member: true, member_ids: [KUBA, TERKA]};
    expect(describeIt(inIt).detail).toBe(`${SINCE} · You, Kuba and 1 more`);
    expect(describeIt({...inIt, member_ids: [KUBA, ME, TERKA]}).detail).toBe(
      `${SINCE} · You, Kuba and 1 more`,
    );
  });

  it('says when it is their own', () => {
    expect(
      describeIt({host_id: ME, is_member: true, member_ids: [ME]}),
    ).toMatchObject({host: 'You host it', detail: `${SINCE} · You`});
  });

  it('counts everybody when nobody can be named', () => {
    const {host, detail} = describeIt({
      host_id: 'somebody',
      member_ids: ['somebody'],
      other_count: 2,
    });
    expect(host).toBeUndefined();
    expect(detail).toBe(`${SINCE} · 3 people`);
  });

  it('uses the name the host typed, or the one every session has', () => {
    expect(describeIt({name: ' Vánoční pivo '}).sessionName).toBe(
      'Vánoční pivo',
    );
    const unnamed = describeIt({name: '  ', timezone: PRAGUE}).sessionName;
    expect(unnamed.trim()).not.toBe('');
  });

  it("names it by the hour the host's day starts at", () => {
    // Wednesday, 05:00
    const early = {
      name: '',
      start_time: Date.UTC(2026, 11, 23, 4),
      timezone: PRAGUE,
    } as const;
    const nameWith = (dayStartHour: DayStartHour) =>
      describeIt(early, undefined, undefined, dayStartHour).sessionName;
    expect(nameWith(0)).toBe('Tuesday night');
    expect(nameWith(4)).toBe('Wednesday morning');
  });
});
