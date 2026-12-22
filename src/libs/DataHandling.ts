import type {DateData} from 'react-native-calendars';
import type {DateString} from '@src/types/onyx/OnyxCommon';
import type {
  CalendarColors,
  SessionsCalendarDayMarking,
} from '@components/SessionsCalendar/types';
import type {
  DrinkingSession,
  DrinkingSessionArray,
  DrinkingSessionList,
  Preferences,
  SessionColorPalette,
  UnitsToColors,
  DrinksToUnits,
  DrinksList,
  DrinkKey,
  Drinks,
} from '@src/types/onyx';
import CONST from '@src/CONST';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import maxBy from 'lodash/maxBy';
import type {TranslationPaths} from '@src/languages/types';
import * as DSUtils from './DrinkingSessionUtils';
import {
  getSessionEntries,
  getSessionEntriesOfType,
  legacyBucketsToEntries,
  sumEntryCounts,
} from './SessionEntries';
import {getRandomInt} from './Choice';
import {isLightHex, resolvePalette} from './SessionColorPalettes';

function formatDate(date: Date): DateString {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(date.getDate()).padStart(2, '0')}` as DateString;
}

/** Convert a timestamp to a Date object */
function timestampToDate(timestamp: number): Date {
  return new Date(timestamp);
}

/** Convert a Date type object to a JSON-type DateData.
 * Month is indexed from 1 in this object
 *
 * @param date Date type object
 * @returns A DateData
 */
function dateToDateData(date: Date): DateData {
  const dateData = {
    dateString: formatDate(date),
    day: date.getDate(),
    month: date.getMonth() + 1,
    timestamp: date.getTime(),
    year: date.getFullYear(),
  };
  return dateData;
}

/**
 * Convert a timestamp to a date string.
 *
 * @param timestamp Timestamp
 * @returns Date string
 */
function timestampToDateString(timestamp: number): DateString {
  return formatDate(timestampToDate(timestamp));
}

function dateStringToDate(dateString: DateString): Date {
  return new Date(dateString);
}

/** Input a DateData and change it to the following month.
 *
 * @param currentDate Current date as a DateData
 * @returns Next month's date as a DateData
 */
const getNextMonth = (currentDate: DateData): DateData => {
  // Setting it to the same day of the next month
  const newDate = new Date(
    currentDate.year,
    currentDate.month - 1,
    currentDate.day,
  );
  const originalMonth = newDate.getMonth();

  newDate.setMonth(originalMonth + 1);
  // If the day got changed because the next month doesn't have that day (e.g. 31 Aug to 1 Sep)
  if ((newDate.getMonth() - originalMonth + 12) % 12 !== 1) {
    newDate.setDate(0); // Setting the date to the last day of the previous month
  }

  return dateToDateData(newDate);
};

/** Input a DateData and change it to the previous month.
 *
 * @param currentDate Current date as a DateData
 * @returns Previous month's date as a DateData
 */
const getPreviousMonth = (currentDate: DateData): DateData => {
  // Setting it to the same day of the previous month
  const newDate = new Date(
    currentDate.year,
    currentDate.month - 1,
    currentDate.day,
  );
  const originalMonth = newDate.getMonth();

  newDate.setMonth(originalMonth - 1);

  // If the day got changed because the previous month doesn't have that day (e.g., 31st March to something not 31st February)
  if ((newDate.getMonth() - originalMonth + 12) % 12 !== 11) {
    newDate.setDate(0); // Setting the date to the last day of the previous month
  }

  return dateToDateData(newDate);
};

/** Based on a collection of DrinkingSession objects, determine a day marking and return it as an object. */
function sessionsToDayMarking(
  sessions: DrinkingSessionArray,
  preferences: Preferences,
): SessionsCalendarDayMarking | null {
  if (isEmptyObject(sessions)) {
    return null;
  }
  const totalUnits = sessions.reduce(
    (sum, session) =>
      sum + DSUtils.calculateTotalUnits(session, preferences.drinks_to_units),
    0,
  );

  const hasBlackout = sessions.some(obj => obj.blackout === true);
  const palette = resolvePalette(preferences.session_color_palette);
  const color: CalendarColors = hasBlackout
    ? palette.black
    : convertUnitsToColors(
        totalUnits,
        preferences.units_to_colors,
        preferences.session_color_palette,
      );

  // Determine text color based on background color luminance
  const textColor = isLightHex(color)
    ? CONST.CALENDAR_COLORS.TEXT.BLACK
    : CONST.CALENDAR_COLORS.TEXT.WHITE;

  const markingObject: SessionsCalendarDayMarking = {
    units: totalUnits,
    marking: {
      color,
      textColor,
      // A logged session with nothing in it is still an alcohol-free day;
      // a blackout never is.
      ...(totalUnits === 0 && !hasBlackout ? {isAlcoholFree: true} : {}),
    },
  };

  return markingObject;
}

/** Sum up all drinks regardless of category
 *
 * @param all_drinks Drinks to sum up.
 */
function sumAllDrinks(drinks: DrinksList | undefined): number {
  if (isEmptyObject(drinks)) {
    return 0;
  }
  return sumEntryCounts(Object.values(legacyBucketsToEntries(drinks, '')));
}

/** Sum up drinks of a specific type of alcohol across multiple sessions
 *
 * @param drinksOjbect DrinksList to sum up.
 * @param drinkType The type of drink to sum.
 */
function sumDrinksOfSingleType(
  drinksObject: DrinksList | undefined,
  drinkType: DrinkKey,
): number {
  if (!drinksObject) {
    return 0;
  }
  return sumEntryCounts(
    Object.values(legacyBucketsToEntries(drinksObject, '')).filter(
      entry => entry.key === drinkType,
    ),
  );
}

/** The number of drinks in a session, every type together. */
function sumSessionDrinks(session: DrinkingSession | null | undefined): number {
  return sumEntryCounts(getSessionEntries(session));
}

/** The number of drinks of one type in a session. */
function sumSessionDrinksOfType(
  session: DrinkingSession | null | undefined,
  drinkType: DrinkKey,
): number {
  return sumEntryCounts(getSessionEntriesOfType(session, drinkType));
}

/** Sum up drinks of a single Drink type object.
 *
 * @param drinkTypes A Drinks kind of object
 * @returns The sum
 */
function sumDrinkTypes(drinkTypes: Drinks): number {
  if (!drinkTypes) {
    return 0;
  }
  // One synthetic bucket; the timestamp is irrelevant to a count.
  const singleBucketTs = 0;
  return sumEntryCounts(
    Object.values(legacyBucketsToEntries({[singleBucketTs]: drinkTypes}, '')),
  );
}

/** Get an array of unique keys that appear in a session */
function getUniqueDrinkTypesInSession(
  session: DrinkingSession,
): DrinkKey[] | undefined {
  if (!session?.drinks && !session?.entries) {
    return undefined;
  }
  const uniqueKeys = new Set<DrinkKey>();
  for (const entry of getSessionEntries(session)) {
    uniqueKeys.add(entry.key);
  }
  return Array.from(uniqueKeys);
}

/** Input a session item and return the timestamp of the last drink
 * consumed in that session.
 *
 * @param session Drinking session array item
 * @returnsTimestamp of the last drink consumed
 */
function getLastDrinkAddedTime(session: DrinkingSession): number | null {
  const entries = getSessionEntries(session);
  if (entries.length === 0) {
    return null;
  }
  // Entries are sorted by time, so the last one is the latest drink.
  return entries[entries.length - 1].ts;
}

/** Enter a dateData and an array of drinking sessions and calculate
 * drinks consumed in the current month.
 *
 * @param dateData DateData
 * @param sessions Array of drinking sessions
 * @returns Number of drinks consumed during the current month
 */
const calculateThisMonthDrinks = (
  dateData: DateData,
  sessions: DrinkingSessionArray,
): number => {
  // Subset to this month's sessions only
  const currentDate = timestampToDate(dateData.timestamp);
  const sessionsThisMonth = DSUtils.getSingleMonthDrinkingSessions(
    currentDate,
    sessions,
    false,
  );
  // Sum up the drinks
  return sessionsThisMonth.reduce(
    (sum, session) => sum + sumSessionDrinks(session),
    0,
  );
};

/** Enter a dateData and an array of drinking sessions and calculate
 * units for drinks consumed in the current month.
 *
 * @param dateData DateData
 * @param sessions Array of drinking sessions
 * @param drinksToUnits Drinks to units conversion object
 * @returns Number of units consumed during the current month
 */
const calculateThisMonthUnits = (
  dateData: DateData,
  sessions: DrinkingSessionArray,
  drinksToUnits: DrinksToUnits,
): number => {
  if (!sessions) {
    return 0;
  }
  // Subset to this month's sessions only
  const currentDate = timestampToDate(dateData.timestamp);
  const sessionsThisMonth = DSUtils.getSingleMonthDrinkingSessions(
    currentDate,
    sessions,
    false,
  );
  // Sum up the drinks
  return sessionsThisMonth.reduce(
    (sum, session) => sum + DSUtils.calculateTotalUnits(session, drinksToUnits),
    0,
  );
};

function getLastStartedSession(
  sessions: DrinkingSessionList | undefined,
): DrinkingSession | undefined {
  if (!sessions) {
    return undefined;
  }
  return maxBy(Object.values(sessions), 'start_time');
}

function getLastStartedSessionId(
  sessions: DrinkingSessionList | undefined,
): string | undefined {
  if (!sessions) {
    return undefined;
  }

  const latestSession = maxBy(
    Object.entries(sessions),
    ([, sessionValue]) => sessionValue.start_time,
  );

  // Return the key (session ID) of the latest session, if it exists
  return latestSession ? latestSession[0] : undefined;
}

/** Generate an object with all available drinks where
 * each drink's value is set to a random integer.
 */

const getRandomDrinksList = (maxDrinkValue = 30): DrinksList => {
  const drinkWithRandomValues: Drinks = {};

  // Loop over each item in DrinkTypesKeys and set its value to a random number between 0 and maxDrinkValue
  for (const key of Object.values(CONST.DRINKS.KEYS)) {
    drinkWithRandomValues[key] = getRandomInt(0, maxDrinkValue);
  }

  // Create a new object with a current timestamp
  const timestamp = Date.now();
  const result: DrinksList = {
    [timestamp]: drinkWithRandomValues,
  };

  return result;
};

/** Generate an object with all available drinks where each drink's value is set to 0.
 */
function getZeroDrinksList(): DrinksList {
  return getRandomDrinksList(0);
}

/** The palette's colours in the order of the units scale, lowest first. */
const UNITS_SCALE_COLORS = ['green', 'yellow', 'orange', 'red'] as const;

/**
 * The step of the units scale that a number of units falls on: an index into
 * `UNITS_SCALE_COLORS`. Ask for this rather than comparing colours, as a
 * custom palette can use one colour for more than one step.
 */
function getUnitsScaleStep(
  units: number,
  unitsToColors: UnitsToColors | undefined,
): number {
  if (!unitsToColors || units === 0) {
    return 0;
  }
  if (units <= unitsToColors.yellow) {
    return 1;
  }
  if (units <= unitsToColors.orange) {
    return 2;
  }
  return 3;
}

/** Convert the units consumed to colors.
 *
 * @param units Number of units consumed
 * @param unitsToColors Information about limits for different colors
 * @returns String
 */
function convertUnitsToColors(
  units: number,
  unitsToColors: UnitsToColors | undefined,
  palette?: SessionColorPalette,
): CalendarColors {
  const step = getUnitsScaleStep(units, unitsToColors);
  return resolvePalette(palette)[UNITS_SCALE_COLORS[step]];
}

/** Insert the key of a drink and find its matching verbose name.
 *
 * @returns The verbose name of that drink.
 */
const findDrinkNameTranslationKey = (key: DrinkKey): TranslationPaths => {
  const drinkKeyToTranslationKey: Record<DrinkKey, string> = {
    [CONST.DRINKS.KEYS.SMALL_BEER]: 'smallBeer',
    [CONST.DRINKS.KEYS.BEER]: 'beer',
    [CONST.DRINKS.KEYS.WINE]: 'wine',
    [CONST.DRINKS.KEYS.WEAK_SHOT]: 'weakShot',
    [CONST.DRINKS.KEYS.STRONG_SHOT]: 'strongShot',
    [CONST.DRINKS.KEYS.COCKTAIL]: 'cocktail',
    [CONST.DRINKS.KEYS.OTHER]: 'other',
  };
  const translationKey = drinkKeyToTranslationKey[key];
  return `drinks.${translationKey}` as TranslationPaths;
};

function toPercentageVerbose(number: number): string {
  if (number > 1 || number < 0) {
    throw new Error('A fraction number must be between 0 and 1.');
  }
  const percentage = number * 100;
  return `${percentage.toFixed(2).toString()}%`;
}

/**
 * Returns an array of keys from the provided object.
 * @param obj - The object to retrieve keys from.
 * @returns An array of keys from the object.
 */
function objKeys(obj: Record<string, unknown> | null | undefined): string[] {
  // Check if obj is an object and not null
  if (obj && typeof obj === 'object') {
    return Object.keys(obj);
  }
  // Return an empty array for non-object inputs or null
  return [];
}

export {
  formatDate,
  timestampToDate,
  timestampToDateString,
  dateToDateData,
  dateStringToDate,
  getNextMonth,
  getPreviousMonth,
  sessionsToDayMarking,
  sumAllDrinks,
  sumDrinksOfSingleType,
  sumDrinkTypes,
  sumSessionDrinks,
  sumSessionDrinksOfType,
  getUniqueDrinkTypesInSession,
  getLastDrinkAddedTime,
  calculateThisMonthDrinks,
  calculateThisMonthUnits,
  getLastStartedSession,
  getLastStartedSessionId,
  getRandomDrinksList,
  getZeroDrinksList,
  UNITS_SCALE_COLORS,
  getUnitsScaleStep,
  convertUnitsToColors,
  findDrinkNameTranslationKey,
  toPercentageVerbose,
  objKeys,
};

// test, getAdjacentMonths, findongoingsession, aggregatesessionsbydays, month entries to colors (move these maybe to a different location), toPercentageVerbose
