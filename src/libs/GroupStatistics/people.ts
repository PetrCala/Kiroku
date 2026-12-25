import {compareIDs, getNameComparator} from '@libs/GroupUtils';
import {toDayNumber} from '@libs/Statistics/ledger';
import type {
  Group,
  GroupStatistics,
  GroupStatisticsPerson,
} from '@src/types/onyx';
import type Locale from '@src/types/onyx/Locale';
import type {UserID, UserList} from '@src/types/onyx/OnyxCommon';
import type {ComparedPerson, PersonDay} from './types';

/**
 * What there is to see of somebody. The server sends no amounts to a user who
 * doesn't show their own. What's stored can be from before they chose to show
 * less, so it's held to that here too, for their own row as well.
 */
function getLevel(
  {days, shares}: GroupStatisticsPerson,
  group: Group | null | undefined,
): ComparedPerson['level'] {
  if (shares !== 'amounts') {
    return shares;
  }
  // A day that came without its amounts would count as none.
  const hasAmounts = Object.values(days ?? {}).every(
    content => typeof content === 'object',
  );
  return hasAmounts && group?.shares_statistics === 'amounts'
    ? 'amounts'
    : 'days';
}

function getDays(
  {days}: GroupStatisticsPerson,
  level: ComparedPerson['level'],
): PersonDay[] {
  if (level === 'month') {
    return [];
  }
  return Object.entries(days ?? {})
    .map(([key, content]) => ({
      day: toDayNumber(key),
      amounts:
        level === 'amounts' && typeof content === 'object'
          ? content
          : undefined,
    }))
    .sort((a, b) => a.day - b.day);
}

/**
 * From which day on everything about somebody is in an answer that begins on
 * `since`. Their whole history is, once the day it began is known.
 */
function getCompleteFrom(
  {shares, from}: GroupStatisticsPerson,
  since: string,
): number {
  return shares === 'month' || from !== undefined
    ? -Infinity
    : toDayNumber(since);
}

/**
 * Everybody to compare: the user first and the others by name, never by what
 * they had (docs/group-statistics.md, 3). The server already chose who's in it.
 * Somebody who left or was unfriended since is taken out here, as in the month
 * comparison (`getGroupMonthRows`), and so is a friend the user hides their data
 * from: the two don't see each other here (6), and the server only says so with
 * the next read.
 *
 * `undefined` as long as there's no answer, which says nothing about who's in it.
 */
function getComparedPeople({
  statistics,
  group,
  userID,
  friends,
  hiddenFrom,
  locale,
}: {
  statistics: GroupStatistics | null | undefined;
  group: Group | null | undefined;
  userID: UserID | undefined;
  friends: UserList | undefined;

  /** Friends who don't see the user's data (`DATA_VISIBILITY`) */
  hiddenFrom?: UserList;
  locale?: Locale;
}): ComparedPerson[] | undefined {
  if (!statistics) {
    return undefined;
  }
  const compareNames = getNameComparator(locale);
  return Object.entries(statistics.people ?? {})
    .filter(
      ([personID]) =>
        !!group?.members?.[personID] &&
        (personID === userID ||
          (!!friends?.[personID] && !hiddenFrom?.[personID])),
    )
    .map(([personID, person]) => {
      const level = getLevel(person, group);
      return {
        userID: personID,
        profile: group?.member_profiles?.[personID],
        isMe: personID === userID,
        level,
        days: getDays(person, level),
        firstDay:
          person.from === undefined ? undefined : toDayNumber(person.from),
        completeFrom: getCompleteFrom(person, statistics.since),
      };
    })
    .sort(
      (a, b) =>
        Number(b.isMe) - Number(a.isMe) ||
        compareNames(a.profile?.display_name, b.profile?.display_name) ||
        compareIDs(a.userID, b.userID),
    );
}

export {getComparedPeople, getCompleteFrom};
