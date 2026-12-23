/** What a group's page says about a session that's on, and whom it names. */
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import describeGroupSession from '@components/Groups/describeGroupSession';
import DateUtils from '@libs/DateUtils';
import CONST from '@src/CONST';
import type {GroupSession} from '@src/types/onyx';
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

function describeIt(overrides: Partial<GroupSession>, friends = [KUBA, TERKA]) {
  return describeGroupSession({
    session: {
      ...buildGroupSession({start_time: START, ...overrides}),
      sessionId: 's1',
    },
    group: buildGroup(),
    userID: ME,
    friends: Object.fromEntries(friends.map(friendID => [friendID, true])),
    timezone: PRAGUE,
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
});
