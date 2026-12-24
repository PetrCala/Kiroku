import type {TupleToUnion} from 'type-fest';
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import {getNextServingStep} from '@libs/SessionCapture';
import type {ServingDimension, StepDirection} from '@libs/SessionCapture';
import type {DrinkServing} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';

/**
 * How a serving is set on the session screen (docs/serving-input.md): what a
 * key of the number pad does to the text being typed, which value a text
 * stands for, and how the pad, the steppers and the "Typed before" chips
 * change the serving together. All of it pure, so it is tested without a
 * screen.
 */

/** Strength is typed in percent and stored as a fraction. */
const ABV_TENTHS = 1000;
const PERCENT_TENTHS = 10;

/** The decimal mark inside a typed text, whatever the language shows. */
const DECIMAL_MARK = '.';
const MAX_DECIMALS = 1;
/** The most digits a value takes, before the decimal mark. */
const MAX_DIGITS: Record<ServingDimension, number> = {ml: 4, abv: 2};

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const DECIMAL_KEY = 'decimal';
const DELETE_KEY = 'delete';

type ServingPadKey =
  TupleToUnion<typeof DIGITS> | typeof DECIMAL_KEY | typeof DELETE_KEY;

/**
 * What is typed on the pad. `null` means nothing yet: the value is selected,
 * and the next key replaces it.
 */
type TypedText = string | null;

/** The text after one key. A key that does nothing leaves it as it was. */
function typeServingKey(
  dimension: ServingDimension,
  text: TypedText,
  key: ServingPadKey,
): TypedText {
  const typed = text ?? '';
  if (key === DELETE_KEY) {
    return typed.slice(0, -1);
  }
  const [whole, decimals] = typed.split(DECIMAL_MARK);
  if (key === DECIMAL_KEY) {
    if (dimension === 'ml' || decimals !== undefined) {
      return text;
    }
    return `${whole || '0'}${DECIMAL_MARK}`;
  }
  if (decimals !== undefined) {
    return decimals.length < MAX_DECIMALS ? `${typed}${key}` : text;
  }
  if (whole === '0') {
    return key;
  }
  return whole.length < MAX_DIGITS[dimension] ? `${whole}${key}` : text;
}

/**
 * A value the way a typed one is stored: whole millilitres, and strength as
 * tenths of a percent over 1000. Two equal strengths are then the same number,
 * which is how servings are compared.
 */
function roundServingValue(dimension: ServingDimension, value: number): number {
  return dimension === 'ml'
    ? Math.round(value)
    : Math.round(value * ABV_TENTHS) / ABV_TENTHS;
}

function isServingValueInRange(
  dimension: ServingDimension,
  value: number,
): boolean {
  const {min, max} = CONST.DRINK_SERVING_LIMITS[dimension];
  return value >= min && value <= max;
}

/** The value a typed text stands for; none while it is empty or out of range. */
function parseServingText(
  dimension: ServingDimension,
  text: string,
): number | undefined {
  if (!text) {
    return undefined;
  }
  const typed = Number(text);
  const value =
    dimension === 'ml'
      ? typed
      : Math.round(typed * PERCENT_TENTHS) / ABV_TENTHS;
  return isServingValueInRange(dimension, value) ? value : undefined;
}

/** A serving the user set, and the latest drink of its type at the time. */
type PickedServing = {
  serving: DrinkServing;
  latestEntryId: SessionEntryId | undefined;
};

/** The number pad while it is open. */
type ServingPadState = {
  /** The drink type it was opened for */
  drinkKey: DrinkKey;

  dimension: ServingDimension;

  text: TypedText;

  /** The value it opened on: what an unfinished one goes back to */
  openedOn: number;
};

type ServingInputState = {
  /** The servings the user set, by drink type */
  picked: Partial<Record<DrinkKey, PickedServing>>;

  pad: ServingPadState | null;
};

/** What a change is made to: the drink type on the wheel, as it is now. */
type ServingContext = {
  drinkKey: DrinkKey;

  /** The latest drink of the type in the session */
  latestEntryId: SessionEntryId | undefined;

  /** The serving the type is offered at until the user sets one */
  offered: DrinkServing;
};

type ServingInputAction =
  | {type: 'toggle'; dimension: ServingDimension; context: ServingContext}
  | {type: 'press'; key: ServingPadKey; context: ServingContext}
  | {type: 'set'; value: number; context: ServingContext}
  | {
      type: 'step';
      dimension: ServingDimension;
      direction: StepDirection;
      context: ServingContext;
    }
  | {type: 'close'; latestEntryId: SessionEntryId | undefined};

const INITIAL_SERVING_INPUT: ServingInputState = {picked: {}, pad: null};

/**
 * The serving the add button logs. A serving the user set holds until another
 * drink of its type is logged, or its latest one is removed; from then on the
 * type follows the session again. An open pad keeps it still: nothing that
 * comes in from elsewhere changes a value while it is being typed.
 */
function getServingOnScreen(
  state: ServingInputState,
  {drinkKey, latestEntryId, offered}: ServingContext,
): DrinkServing {
  const picked = state.picked[drinkKey];
  const isHeld =
    state.pad?.drinkKey === drinkKey || picked?.latestEntryId === latestEntryId;
  return picked && isHeld ? picked.serving : offered;
}

/** Whether what is typed is no value: the field is empty or out of range. */
function isTypedTextUnfinished(pad: ServingPadState | null): boolean {
  return (
    !!pad &&
    pad.text !== null &&
    parseServingText(pad.dimension, pad.text) === undefined
  );
}

/** Whether what is typed is past a limit. An empty field is not. */
function isTypedTextOutOfRange(pad: ServingPadState | null): boolean {
  return !!pad?.text && isTypedTextUnfinished(pad);
}

/**
 * The serving a press of plus or minus starts from: the one on screen, with
 * the value the pad opened on in place of one that isn't finished.
 */
function getServingToStep(
  state: ServingInputState,
  dimension: ServingDimension,
  context: ServingContext,
): DrinkServing {
  const serving = getServingOnScreen(state, context);
  const {pad} = state;
  return pad?.dimension === dimension && isTypedTextUnfinished(pad)
    ? {...serving, [dimension]: pad.openedOn}
    : serving;
}

/** Take the pad away; a value that isn't finished goes back to what it was. */
function closePad(
  state: ServingInputState,
  latestEntryId: SessionEntryId | undefined,
): ServingInputState {
  const {pad, picked} = state;
  const held = pad ? picked[pad.drinkKey] : undefined;
  if (!pad || !held) {
    return {...state, pad: null};
  }
  const serving = isTypedTextUnfinished(pad)
    ? {...held.serving, [pad.dimension]: pad.openedOn}
    : held.serving;
  return {
    pad: null,
    picked: {...picked, [pad.drinkKey]: {serving, latestEntryId}},
  };
}

function servingInputReducer(
  state: ServingInputState,
  action: ServingInputAction,
): ServingInputState {
  if (action.type === 'close') {
    return state.pad ? closePad(state, action.latestEntryId) : state;
  }

  const {context} = action;
  const {drinkKey, latestEntryId} = context;
  const withServing = (serving: DrinkServing) => ({
    ...state.picked,
    [drinkKey]: {serving, latestEntryId},
  });

  switch (action.type) {
    case 'toggle': {
      const closed = closePad(state, latestEntryId);
      if (state.pad?.dimension === action.dimension) {
        return closed;
      }
      const serving = getServingOnScreen(closed, context);
      return {
        picked: {...closed.picked, [drinkKey]: {serving, latestEntryId}},
        pad: {
          drinkKey,
          dimension: action.dimension,
          text: null,
          openedOn: serving[action.dimension],
        },
      };
    }
    case 'press': {
      const {pad} = state;
      if (!pad) {
        return state;
      }
      const text = typeServingKey(pad.dimension, pad.text, action.key);
      if (text === pad.text) {
        return state;
      }
      const value = parseServingText(pad.dimension, text ?? '');
      return {
        pad: {...pad, text},
        picked:
          value === undefined
            ? state.picked
            : withServing({
                ...getServingOnScreen(state, context),
                [pad.dimension]: value,
              }),
      };
    }
    case 'set': {
      const {pad} = state;
      if (!pad) {
        return state;
      }
      return {
        pad: {...pad, text: null},
        picked: withServing({
          ...getServingOnScreen(state, context),
          [pad.dimension]: action.value,
        }),
      };
    }
    case 'step': {
      const {dimension, direction} = action;
      const {pad} = state;
      const from = getServingToStep(state, dimension, context);
      const next = getNextServingStep(drinkKey, from, dimension, direction);
      if (next === undefined) {
        return state;
      }
      return {
        pad: pad?.dimension === dimension ? {...pad, text: null} : pad,
        picked: withServing({...from, [dimension]: next}),
      };
    }
    default:
      return state;
  }
}

/** The parts a language writes a serving's value in, around the number. */
type ServingValueFormat = {
  /** What comes before the number; nothing, in the languages so far */
  before: string;

  /** The unit, with the space before it when the language has one */
  after: string;

  /** The mark the language's own strings use, for the pad to type the same */
  decimalMark: string;
};

/**
 * How the language writes a value of `dimension`, read from the string that
 * shows one. The pad has to put a caret between the number and its unit, and
 * its decimal key has to type the mark the finished value will be shown with.
 */
function getServingValueFormat(
  dimension: ServingDimension,
  translate: LocaleContextProps['translate'],
): ServingValueFormat {
  const label =
    dimension === 'ml'
      ? translate('liveSessionScreen.servingVolume', {ml: 5, abv: 0})
      : translate('liveSessionScreen.servingStrength', {ml: 0, abv: 0.5});
  const [, before = '', number = '', after = ''] =
    (dimension === 'ml' ? /^(.*?)(5)(.*)$/ : /^(.*?)(0\D5)(.*)$/).exec(label) ??
    [];
  return {
    // The parts are drawn beside each other, where a plain space at the edge
    // of one would be dropped.
    before: before.replace(/ /g, '\u00a0'),
    after: after.replace(/ /g, '\u00a0'),
    decimalMark: number.replace(/\d/g, '') || DECIMAL_MARK,
  };
}

export {
  DECIMAL_KEY,
  DECIMAL_MARK,
  DELETE_KEY,
  DIGITS,
  getServingOnScreen,
  getServingToStep,
  getServingValueFormat,
  INITIAL_SERVING_INPUT,
  isServingValueInRange,
  isTypedTextOutOfRange,
  isTypedTextUnfinished,
  parseServingText,
  roundServingValue,
  servingInputReducer,
  typeServingKey,
};
export type {
  ServingContext,
  ServingInputState,
  ServingPadKey,
  ServingPadState,
  ServingValueFormat,
  TypedText,
};
