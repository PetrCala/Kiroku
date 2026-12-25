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

function getDays({days, shares}: GroupStatisticsPerson): PersonDay[] {
  if (shares === 'month') {
    return [];
  }
  return Object.entries(days ?? {})
    .map(([key, content]) => ({
      day: toDayNumber(key),
      amounts:
        shares === 'amounts' && typeof content === 'object'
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
 * comparison (`getGroupMonthRows`).
 *
 * `undefined` as long as there's no answer, which says nothing about who's in it.
 */
function getComparedPeople({
  statistics,
  group,
  userID,
  friends,
  locale,
}: {
  statistics: GroupStatistics | null | undefined;
  group: Group | null | undefined;
  userID: UserID | undefined;
  friends: UserList | undefined;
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
        (personID === userID || !!friends?.[personID]),
    )
    .map(([personID, person]) => {
      const days = getDays(person);
      // A day without its amounts would count as none.
      const hasAmounts = days.every(({amounts}) => !!amounts);
      return {
        userID: personID,
        profile: group?.member_profiles?.[personID],
        isMe: personID === userID,
        level:
          person.shares === 'amounts' && !hasAmounts ? 'days' : person.shares,
        days,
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
