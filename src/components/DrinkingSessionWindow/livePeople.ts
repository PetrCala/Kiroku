import toArray from 'lodash/toArray';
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

/** What of the screen's width a line can't have: the card's margins and insets. */
const LINE_INSETS = 48;

/** More kinds of drinks than this would leave no room for the name. */
const MAX_DRINK_KINDS = 3;

// What else is in somebody's row, as `LivePersonRow` draws it.
const LINE_GAP = 10;
const STATE_GAP = 8;
/** The dot of "Live" and the space after it */
const LIVE_DOT_WIDTH = 12;
const DRINK_GAP = 8;
/** A drink's icon and the space before its count */
const DRINK_ICON_WIDTH = 16;
const MIN_UNITS_WIDTH = 24;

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

/**
 * First names, and where two people share one, as much of the surname as tells
 * them apart: "Jana N.", or "Jana Nová." beside "Jana Novo.".
 */
function getShortNames(names: string[]): string[] {
  const parts = names.map(name => {
    const [first, ...others] = name.trim().split(/\s+/);
    // By what is seen as one character: an emoji is several of a string's.
    return {first, last: toArray(others.at(-1) ?? '')};
  });
  return parts.map(({first, last}, index) => {
    const namesakes = parts.filter(
      (other, otherIndex) => otherIndex !== index && other.first === first,
    );
    if (namesakes.length === 0 || last.length === 0) {
      return first;
    }
    const surname = last.join('');
    // Nothing tells two people of the same name apart.
    const others = namesakes
      .map(other => other.last.join(''))
      .filter(other => other !== surname);
    const starts = last.map((_, end) => last.slice(0, end + 1).join(''));
    const start =
      starts.find(text => others.every(other => !other.startsWith(text))) ??
      surname;
    return `${first} ${start}${start === surname ? '' : '.'}`;
  });
}

/** About how wide a character of the app's bold font is, for a font size of 1. */
function getCharacterWidth(character: string): number {
  if (/^[ .,:'’\-ijlrtfI]/.test(character)) {
    return 0.32;
  }
  if (/^[mwMW]/.test(character)) {
    return 0.9;
  }
  if (/^\d/.test(character)) {
    return 0.58;
  }
  // Emoji, and scripts whose characters are about as wide as they're high.
  if (character > '\u2600') {
    return 1.3;
  }
  return character === character.toLowerCase() ? 0.57 : 0.74;
}

/** About how wide a text is on one line. Rather too wide than too narrow. */
function getTextWidth(text: string, fontSize: number): number {
  return toArray(text).reduce(
    (width, character) => width + getCharacterWidth(character) * fontSize,
    0,
  );
}

type DrinkKindsParams = {
  /** The name on the row, as short as it gets */
  name: string;

  /** Where they stand, in words. Can be empty. */
  state: string;

  /** Whether that is "Live", which has its dot */
  hasLiveDot: boolean;

  /** Whether that says how old the number is */
  isAgeStated: boolean;

  /** How many of each kind they had, in the row's order */
  counts: number[];

  units: number;
  windowWidth: number;
};

/**
 * How many kinds of drinks a row has room for. The name goes first: with the age
 * said, or a name that would be cut off, there are two of them, and then one. It
 * follows from the texts and the screen's width. Measured, the row would be drawn
 * once with too many and then jump.
 */
function getDrinkKindCount({
  name,
  state,
  hasLiveDot,
  isAgeStated,
  counts,
  units,
  windowWidth,
}: DrinkKindsParams): number {
  const label = variables.fontSizeLabel;
  const room =
    windowWidth -
    LINE_INSETS -
    variables.avatarSizeSmaller -
    LINE_GAP -
    LINE_GAP -
    Math.max(
      MIN_UNITS_WIDTH,
      getTextWidth(String(units), variables.livePersonUnitsFontSize),
    );
  const nameWidth =
    getTextWidth(name, variables.fontSizeNormal) +
    (state ? STATE_GAP + getTextWidth(state, label) : 0) +
    (hasLiveDot ? LIVE_DOT_WIDTH : 0);
  const getDrinksWidth = (kindCount: number) =>
    counts
      .slice(0, kindCount)
      .reduce(
        (width, count) =>
          width +
          DRINK_GAP +
          DRINK_ICON_WIDTH +
          getTextWidth(String(count), label),
        LINE_GAP - DRINK_GAP,
      );

  let kindCount = Math.min(
    counts.length,
    isAgeStated ? MAX_DRINK_KINDS - 1 : MAX_DRINK_KINDS,
  );
  while (kindCount > 1 && nameWidth + getDrinksWidth(kindCount) > room) {
    kindCount -= 1;
  }
  return kindCount;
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
  getDrinkKindCount,
  getLiveLineCount,
  getLivePeople,
  getShortNames,
  LINE_INSETS,
  splitLivePeople,
};
export type {LivePerson};
