import getJoinedStateText from '@components/JoinedSession/getJoinedStateText';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {getResolvedPalette} from '@hooks/useResolvedPalette';
import type {JoinedRow, JoinedRows} from '@hooks/useJoinedRows';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import {getSessionNumbers} from '@libs/SessionNumbers';
import type {SessionNumbers} from '@libs/SessionNumbers';
import variables from '@styles/variables';
import type {Preferences, UserDataList} from '@src/types/onyx';

/** Somebody else in the link, with their number when there's one to show. */
type LivePerson = {
  row: JoinedRow;
  numbers?: SessionNumbers;
};

/**
 * Everything on the live screen but the wheel and the others' lines: the header,
 * the tabs, the user's own number, the last drink in one row, the bar with the
 * serving, and Add. Has to follow when one of them changes its height.
 */
const REST_OF_SCREEN = 404;

/** About four rows of the wheel stay in sight, whoever joins. */
const MIN_WHEEL_ROWS = 3.75;

/** The others never have more lines than this, however high the screen is. */
const MAX_LINES = 3;

/**
 * How many lines the others get on a screen of this height, without what the
 * system takes of it. One of them is always there.
 */
function getLiveLineCount(screenHeight: number): number {
  const room =
    screenHeight -
    REST_OF_SCREEN -
    MIN_WHEEL_ROWS * variables.drinkWheelRowHeight;
  const lines = Math.floor(room / variables.livePeopleLineHeight);
  return Math.min(MAX_LINES, Math.max(1, lines));
}

/** Who gets a line of their own, and who shares the last one. */
function splitLivePeople(
  people: LivePerson[],
  lineCount: number,
): {rows: LivePerson[]; rest: LivePerson[]} {
  if (people.length <= lineCount) {
    return {rows: people, rest: []};
  }
  const rowCount = lineCount - 1;
  return {rows: people.slice(0, rowCount), rest: people.slice(rowCount)};
}

/**
 * The others with their numbers, by each owner's own factors and colours, as on
 * every card. Without the factors a drink counts nothing, so until those are here
 * there's no number either.
 */
function getLivePeople(
  rows: JoinedRows['rows'],
  userDataList: UserDataList | undefined,
  ownPreferences: Preferences | undefined,
): LivePerson[] {
  return rows.map(row => {
    const preferences = userDataList?.[row.userID]?.preferences;
    if (!row.item || !preferences?.drinks_to_units) {
      return {row};
    }
    const {session} = row.item;
    return {
      row,
      numbers: getSessionNumbers(session, {
        preferences,
        palette: getResolvedPalette(preferences, ownPreferences),
        ownerID: row.userID,
        // How long it has been going on isn't shown here, so nothing has to be
        // drawn again as the minutes pass.
        now: session.start_time,
      }),
    };
  });
}

/** First names, with an initial where two people share one: "Jana N.". */
function getShortNames(names: string[]): string[] {
  const parts = names.map(name => name.trim().split(/\s+/));
  return parts.map(([first, ...others], index) => {
    const isShared = parts.some(
      ([other], otherIndex) => otherIndex !== index && other === first,
    );
    const last = others.at(-1);
    return isShared && last ? `${first} ${last[0]}.` : first;
  });
}

/** What a screen reader says for one person: "Jana Nováková, Live, 4 units". */
function describeLivePerson(
  {row, numbers}: LivePerson,
  statedAsOf: JoinedRows['statedAsOf'],
  translate: LocaleContextProps['translate'],
): string {
  return [
    row.name,
    getJoinedStateText({...row, statedAsOf}, translate),
    numbers &&
      `${numbers.units} ${translate('sessionNumbers.units', {
        unitCount: numbers.units,
      })}`,
    numbers?.isBlackout && translate('liveSessionScreen.blackout'),
    ...(numbers?.drinkCounts ?? []).map(
      ({key, count}) =>
        `${translate(findDrinkNameTranslationKey(key))} ${translate(
          'liveSessionScreen.entryMultiplier',
          {count},
        )}`,
    ),
  ]
    .filter(Boolean)
    .join(', ');
}

export {
  describeLivePerson,
  getLiveLineCount,
  getLivePeople,
  getShortNames,
  splitLivePeople,
};
export type {LivePerson};
