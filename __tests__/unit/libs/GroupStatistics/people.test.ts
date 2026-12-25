/* eslint-disable @typescript-eslint/naming-convention -- the made-up histories are keyed by their days */
import {
  getComparedPeople,
  getFiguresToChoose,
  getGroupSharing,
} from '@libs/GroupStatistics';
import {toDayNumber} from '@libs/Statistics/ledger';
import type {GroupStatisticsPerson} from '@src/types/onyx';
import {ADAM, buildGroup, KUBA, ME, TERKA} from '../../../utils/groupFixtures';
import {
  beers,
  buildGroupStatistics,
  drinker,
  FRIENDS,
} from '../../../utils/groupStatisticsFixtures';

const group = buildGroup();

function peopleOf(
  people: Record<string, GroupStatisticsPerson>,
  rest: Partial<Parameters<typeof getComparedPeople>[0]> = {},
) {
  return getComparedPeople({
    statistics: buildGroupStatistics({people}),
    group,
    userID: ME,
    friends: FRIENDS,
    ...rest,
  });
}

describe('who is compared', () => {
  const everybody = {
    [TERKA]: drinker({'2026-12-01': 9}),
    [KUBA]: drinker({'2026-12-01': 1}),
    [ME]: drinker({'2026-12-01': 5}),
  };

  it('is the user first and the others by name, whatever they had', () => {
    expect(peopleOf(everybody)?.map(({userID}) => userID)).toEqual([
      ME,
      KUBA,
      TERKA,
    ]);
    const renamed = buildGroup({
      member_profiles: {
        [KUBA]: {display_name: 'Žaneta'},
        [TERKA]: {display_name: 'Čeněk', photo_url: 'https://photo'},
        [ME]: {display_name: 'Já'},
      },
    });
    const people = peopleOf(everybody, {group: renamed, locale: 'cs_cz'});
    expect(people?.map(({userID}) => userID)).toEqual([ME, TERKA, KUBA]);
    expect(people?.at(1)?.profile).toEqual({
      display_name: 'Čeněk',
      photo_url: 'https://photo',
    });
    expect(people?.map(({isMe}) => isMe)).toEqual([true, false, false]);
  });

  it('leaves out who is not a friend any more, and who left the group', () => {
    const people = peopleOf({
      ...everybody,
      [ADAM]: drinker({'2026-12-01': 1}),
      gone: drinker({'2026-12-01': 1}),
    });
    expect(people?.map(({userID}) => userID)).toEqual([ME, KUBA, TERKA]);
  });

  it('is not known before there is an answer', () => {
    expect(
      getComparedPeople({
        statistics: undefined,
        group,
        userID: ME,
        friends: FRIENDS,
      }),
    ).toBeUndefined();
  });

  it('has the days in order, with amounts only of who shows them', () => {
    const days = {'2026-12-10': beers(2), '2026-11-30': beers(1)};
    const people = peopleOf({
      [ME]: {shares: 'amounts', days, from: '2026-11-30'},
      [KUBA]: {shares: 'days', days: {'2026-12-10': true, '2026-12-02': true}},
      [TERKA]: {shares: 'month'},
    });
    expect(people?.map(({days: list}) => list)).toEqual([
      [
        {day: toDayNumber('2026-11-30'), amounts: beers(1)},
        {day: toDayNumber('2026-12-10'), amounts: beers(2)},
      ],
      [{day: toDayNumber('2026-12-02')}, {day: toDayNumber('2026-12-10')}],
      [],
    ]);
  });

  it('counts no amounts for somebody with a day that came without them', () => {
    const [me] =
      peopleOf({
        [ME]: {
          shares: 'amounts',
          days: {'2026-12-10': true, '2026-12-11': beers(3)},
        },
      }) ?? [];
    expect(me.level).toBe('days');
  });

  it('knows from when on somebody is all here', () => {
    const people = peopleOf({
      [ME]: drinker({'2026-12-10': 1}),
      [KUBA]: drinker({'2026-12-10': 1}, {from: '2026-12-10'}),
      [TERKA]: {shares: 'month'},
    });
    expect(
      people?.map(({firstDay, completeFrom}) => [firstDay, completeFrom]),
    ).toEqual([
      [undefined, toDayNumber('2026-10-01')],
      [toDayNumber('2026-12-10'), -Infinity],
      [undefined, -Infinity],
    ]);
  });
});

describe('what the user shares', () => {
  it.each([
    [{shares_month: true, shares_statistics: 'amounts'}, 'amounts'],
    [{shares_month: true, shares_statistics: 'days'}, 'days'],
    [{shares_month: true}, 'month'],
    [{shares_month: false}, 'nothing'],
    [undefined, 'nothing'],
  ] as const)('for %j is %s', (choice, sharing) => {
    expect(getGroupSharing(choice)).toBe(sharing);
  });

  it('decides which figures there are to choose from', () => {
    expect(getFiguresToChoose('amounts')).toEqual([
      'freeDays',
      'units',
      'sessions',
      'drinks',
    ]);
    (['days', 'month', 'nothing'] as const).forEach(sharing => {
      expect(getFiguresToChoose(sharing)).toEqual(['freeDays']);
    });
  });
});
