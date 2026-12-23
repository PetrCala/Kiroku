import {isSameServing} from '@libs/SessionEntries';
import type {DrinkServing} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {DrinkKey, UsualDrinks, UsualServing} from '@src/types/onyx';

/**
 * What somebody usually drinks (docs/onboarding.md): reading the stored
 * preference, what the picker starts from, and what it saves. Pure functions;
 * `useUsualDrinks` reads the preference in a component and
 * `Preferences.saveUsualDrinks` writes it.
 */

const {KEYS} = CONST.DRINKS;

/**
 * The drink types in the order people log them most, which is what somebody
 * who picked nothing gets. The picker lists them in `PICKER_DRINK_ORDER`.
 */
const GENERAL_DRINK_ORDER: readonly DrinkKey[] = [
  KEYS.BEER,
  KEYS.STRONG_SHOT,
  KEYS.WINE,
  KEYS.WEAK_SHOT,
  KEYS.OTHER,
  KEYS.COCKTAIL,
  KEYS.SMALL_BEER,
];

/**
 * The picker's rows from top to bottom. People scan these for the drinks they
 * know they have, so like sits with like and "Other", which only means
 * something after the rest, ends them. How often a drink is logged has no say
 * here: by that order the small beer stands furthest from the beer.
 */
const PICKER_DRINK_ORDER: readonly DrinkKey[] = [
  KEYS.BEER,
  KEYS.SMALL_BEER,
  KEYS.WINE,
  KEYS.STRONG_SHOT,
  KEYS.WEAK_SHOT,
  KEYS.COCKTAIL,
  KEYS.OTHER,
];

/** How many picked drinks the first-drink list on Home has room for. */
const MAX_FIRST_DRINKS = 4;

/** How many drinks that list guesses at when nothing is picked. */
const FIRST_DRINKS_WITHOUT_PICK = 3;

/**
 * Common pours in Czechia and Slovakia that differ from the app's defaults, in
 * millilitres. The strength stays the type's default.
 */
const CZECHOSLOVAK_POURS: Partial<Record<DrinkKey, number>> = {
  [KEYS.SMALL_BEER]: 300,
  [KEYS.WINE]: 200,
};

/** The local pours by ISO 3166-1 alpha-2 country code. */
const LOCAL_POURS = new Map<string, Partial<Record<DrinkKey, number>>>([
  ['CZ', CZECHOSLOVAK_POURS],
  ['SK', CZECHOSLOVAK_POURS],
]);

/** What the picker holds while it's open. Its rows show and change this. */
type UsualDrinksPick = {
  /** The picked drinks, in the order picked */
  order: DrinkKey[];

  /**
   * The serving of every drink type, picked or not, so a row has one to show
   * the moment it's picked. Only those of picked drinks are saved.
   */
  servings: Record<DrinkKey, DrinkServing>;
};

type SettingsPickOptions = {
  /** What is saved, as `useUsualDrinks` returns it */
  usualDrinks: UsualDrinks | undefined;

  /** The drinks the user logs most (`getMostLoggedDrinkKeys`), most first */
  mostLoggedDrinkKeys: readonly DrinkKey[];

  /** The device's country (`getDeviceCountryCode`) */
  countryCode: string | undefined;
};

type SaveOptions = {
  /** What is saved, as `useUsualDrinks` returns it */
  usualDrinks: UsualDrinks | undefined;

  /** Whether the picker shows servings, which `SESSIONS_V2_SCHEMA` decides */
  hasServings: boolean;

  /** When the user saved (ms), by the device's clock like a session's id */
  now?: number;
};

type SettingsSaveOptions = SaveOptions & {
  /** The pick the screen opened with (`getSettingsPick`) */
  startingPick: UsualDrinksPick;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isDrinkKey(value: unknown): value is DrinkKey {
  return GENERAL_DRINK_ORDER.some(key => key === value);
}

/** Whether `value` has a known drink and a serving a session entry could have. */
function isUsualServing(value: unknown): value is UsualServing {
  if (!isRecord(value)) {
    return false;
  }
  const {key, volume_ml: volumeMl, abv} = value;
  return (
    isDrinkKey(key) &&
    typeof volumeMl === 'number' &&
    Number.isFinite(volumeMl) &&
    volumeMl > 0 &&
    typeof abv === 'number' &&
    abv >= 0 &&
    abv <= 1
  );
}

/**
 * The items of a stored list. The database drops an empty list, and hands back
 * one with gaps as an object keyed by index.
 */
function toItems(value: unknown): unknown[] {
  return isRecord(value) ? Object.values(value) : [];
}

/**
 * The stored preference as the rest of the app can use it: both lists present,
 * unknown and repeated drinks left out, servings that couldn't be logged left
 * out. Whatever is wrong with one drink never costs the others.
 *
 * `undefined` when nothing says the user was ever asked. A skip is an empty
 * `order` with its `order_at`.
 */
function normalizeUsualDrinks(stored: unknown): UsualDrinks | undefined {
  if (!isRecord(stored)) {
    return undefined;
  }
  const order = [...new Set(toItems(stored.order).filter(isDrinkKey))];
  const servings: UsualServing[] = [];
  for (const item of toItems(stored.servings)) {
    if (isUsualServing(item) && !servings.some(({key}) => key === item.key)) {
      servings.push({key: item.key, volume_ml: item.volume_ml, abv: item.abv});
    }
  }
  const storedAt = stored.order_at;
  const orderAt =
    typeof storedAt === 'number' && Number.isInteger(storedAt) && storedAt > 0
      ? storedAt
      : 0;
  if (order.length === 0 && servings.length === 0 && orderAt === 0) {
    return undefined;
  }
  return {order, order_at: orderAt, servings};
}

/** The serving the user saved for a drink type, if they saved one. */
function getUsualServing(
  usualDrinks: UsualDrinks | undefined,
  drinkKey: DrinkKey,
): DrinkServing | undefined {
  const serving = usualDrinks?.servings.find(({key}) => key === drinkKey);
  return serving && {ml: serving.volume_ml, abv: serving.abv};
}

/** `drinkKeys` with the picked ones first, as picked, and the rest unmoved. */
function putPickedFirst(
  picked: readonly DrinkKey[],
  drinkKeys: readonly DrinkKey[],
): DrinkKey[] {
  return [...picked, ...drinkKeys.filter(key => !picked.includes(key))];
}

/** The drinks Home offers before the first session, picked or not. */
function getFirstDrinkKeys(usualDrinks: UsualDrinks | undefined): DrinkKey[] {
  const order = usualDrinks?.order ?? [];
  return order.length > 0
    ? order.slice(0, MAX_FIRST_DRINKS)
    : GENERAL_DRINK_ORDER.slice(0, FIRST_DRINKS_WITHOUT_PICK);
}

/** A type's default serving, with the local pour where there is one. */
function getLocalServing(
  drinkKey: DrinkKey,
  countryCode: string | undefined,
): DrinkServing {
  const {ml, abv} = CONST.DRINK_DEFAULTS[drinkKey];
  const pours = countryCode ? LOCAL_POURS.get(countryCode) : undefined;
  return {ml: pours?.[drinkKey] ?? ml, abv};
}

function mapDrinkServings(
  getServing: (drinkKey: DrinkKey) => DrinkServing,
): Record<DrinkKey, DrinkServing> {
  return {
    small_beer: getServing(KEYS.SMALL_BEER),
    beer: getServing(KEYS.BEER),
    cocktail: getServing(KEYS.COCKTAIL),
    other: getServing(KEYS.OTHER),
    strong_shot: getServing(KEYS.STRONG_SHOT),
    weak_shot: getServing(KEYS.WEAK_SHOT),
    wine: getServing(KEYS.WINE),
  };
}

/** What the onboarding step starts from: nothing picked, the local servings. */
function getOnboardingPick(countryCode: string | undefined): UsualDrinksPick {
  return {
    order: [],
    servings: mapDrinkServings(key => getLocalServing(key, countryCode)),
  };
}

/**
 * What the settings screen starts from.
 *
 * - **Order:** the saved pick. Without one, the drinks the user logs most, and
 *   after them any drink that has a saved serving, which would otherwise be in
 *   use with no way to see or change it.
 * - **Servings:** a drink that starts out picked shows the serving the app
 *   offers for it now, the saved one or the type's default, so saving
 *   something else never changes it unseen. The local pours are for drinks
 *   picked from here on.
 */
function getSettingsPick({
  usualDrinks,
  mostLoggedDrinkKeys,
  countryCode,
}: SettingsPickOptions): UsualDrinksPick {
  const savedOrder = usualDrinks?.order ?? [];
  const order =
    savedOrder.length > 0
      ? [...savedOrder]
      : putPickedFirst(
          mostLoggedDrinkKeys,
          (usualDrinks?.servings ?? []).map(({key}) => key),
        );
  return {
    order,
    servings: mapDrinkServings(
      key =>
        getUsualServing(usualDrinks, key) ??
        getLocalServing(key, order.includes(key) ? undefined : countryCode),
    ),
  };
}

/**
 * The pick after a tap on a drink's row. Picking adds the drink at the end,
 * also when it was picked before. Its serving stays as it was left.
 */
function togglePickedDrink(
  pick: UsualDrinksPick,
  drinkKey: DrinkKey,
): UsualDrinksPick {
  const order = pick.order.includes(drinkKey)
    ? pick.order.filter(key => key !== drinkKey)
    : [...pick.order, drinkKey];
  return {...pick, order};
}

/**
 * These servings as they are stored: only those that differ from their type's
 * default, which is what a drink without a saved serving gets anyway.
 */
function toUsualServings(
  drinkKeys: readonly DrinkKey[],
  getServing: (drinkKey: DrinkKey) => DrinkServing | undefined,
): UsualServing[] {
  return drinkKeys.flatMap(key => {
    const serving = getServing(key);
    return !serving || isSameServing(serving, CONST.DRINK_DEFAULTS[key])
      ? []
      : [{key, volume_ml: serving.ml, abv: serving.abv}];
  });
}

/**
 * What the onboarding step saves, "Skip" included: the step asks for the
 * order, so it's an answer either way.
 *
 * Without servings in the picker, the saved ones stay as they are. The pick
 * still holds some, the local pours among them, but nobody saw those.
 */
function getUsualDrinksFromOnboarding(
  {order, servings}: UsualDrinksPick,
  {usualDrinks, hasServings, now = Date.now()}: SaveOptions,
): UsualDrinks {
  return {
    order: [...order],
    order_at: now,
    servings: hasServings
      ? toUsualServings(order, key => servings[key])
      : [...(usualDrinks?.servings ?? [])],
  };
}

/**
 * What the settings screen saves: what the user changed there, on top of what
 * is stored by now, which another device may have changed since the screen
 * opened.
 *
 * - **Order:** counts as answered again only when it's another one than the
 *   screen opened with. Otherwise the stored one stays, so a changed serving
 *   doesn't renew an old pick, and doesn't turn the drinks somebody logs most
 *   into a pick they never made.
 * - **Servings:** those of drinks picked here or stepped here. Every other
 *   drink keeps its stored one, also a drink this screen never showed as
 *   picked, as long as the stored order stays.
 */
function getUsualDrinksFromSettings(
  {order, servings}: UsualDrinksPick,
  {
    usualDrinks,
    hasServings,
    startingPick,
    now = Date.now(),
  }: SettingsSaveOptions,
): UsualDrinks {
  const storedServings = usualDrinks?.servings ?? [];
  const isSameOrder =
    order.length === startingPick.order.length &&
    order.every((key, index) => key === startingPick.order.at(index));

  const isServingFromHere = (key: DrinkKey) =>
    order.includes(key) &&
    (!startingPick.order.includes(key) ||
      !isSameServing(servings[key], startingPick.servings[key]));
  const drinkKeys = isSameOrder
    ? putPickedFirst(
        order,
        storedServings.map(({key}) => key),
      )
    : order;

  return {
    order: isSameOrder ? [...(usualDrinks?.order ?? [])] : [...order],
    order_at: isSameOrder ? (usualDrinks?.order_at ?? 0) : now,
    servings: hasServings
      ? toUsualServings(drinkKeys, key =>
          isServingFromHere(key)
            ? servings[key]
            : getUsualServing(usualDrinks, key),
        )
      : [...storedServings],
  };
}

export {
  GENERAL_DRINK_ORDER,
  PICKER_DRINK_ORDER,
  getFirstDrinkKeys,
  getOnboardingPick,
  getSettingsPick,
  getUsualDrinksFromOnboarding,
  getUsualDrinksFromSettings,
  getUsualServing,
  normalizeUsualDrinks,
  putPickedFirst,
  togglePickedDrink,
};
export type {UsualDrinksPick};
