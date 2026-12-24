/**
 * How a serving is set on the session screen (`@libs/ServingInput`): what the
 * number pad's keys type, which value a text stands for, and how the pad and
 * the steppers change the serving together. The add button logs whatever this
 * says is on screen, so the two must never disagree.
 */
import {
  getServingOnScreen,
  getServingValueFormat,
  INITIAL_SERVING_INPUT,
  isTypedTextOutOfRange,
  isTypedTextUnfinished,
  openServingDraft,
  parseServingText,
  servingInputReducer,
  typeServingKey,
} from '@libs/ServingInput';
import type {
  ServingContext,
  ServingInputState,
  ServingPadKey,
  TypedText,
} from '@libs/ServingInput';
import type {ServingDimension} from '@libs/SessionCapture';
import csCz from '@src/languages/cs_cz';
import en from '@src/languages/en';

type Translate = Parameters<typeof getServingValueFormat>[1];

/** The keys of "4.4<" one by one: `.` is the decimal key and `<` deletes. */
function toKeys(keys: string): ServingPadKey[] {
  return [...keys].map(key => {
    if (key === '.') {
      return 'decimal';
    }
    return key === '<' ? 'delete' : (key as ServingPadKey);
  });
}

function typeKeys(
  dimension: ServingDimension,
  keys: string,
  from: TypedText = null,
): TypedText {
  return toKeys(keys).reduce(
    (text, key) => typeServingKey(dimension, text, key),
    from,
  );
}

describe('typeServingKey', () => {
  it('replaces a selected value with the first digit', () => {
    expect(typeKeys('abv', '4')).toBe('4');
    expect(typeKeys('ml', '3')).toBe('3');
  });

  it('empties the field when a selected value is deleted', () => {
    expect(typeKeys('abv', '<')).toBe('');
    expect(typeKeys('abv', '<<')).toBe('');
  });

  it('takes a strength of two digits and one decimal', () => {
    expect(typeKeys('abv', '4.4')).toBe('4.4');
    expect(typeKeys('abv', '12.5')).toBe('12.5');
    expect(typeKeys('abv', '123')).toBe('12');
    expect(typeKeys('abv', '4.45')).toBe('4.4');
    expect(typeKeys('abv', '4..5')).toBe('4.5');
  });

  it('starts a decimal with a zero', () => {
    expect(typeKeys('abv', '.')).toBe('0.');
    expect(typeKeys('abv', '<.5')).toBe('0.5');
  });

  it('drops a leading zero for the next digit', () => {
    expect(typeKeys('abv', '05')).toBe('5');
    expect(typeKeys('abv', '00')).toBe('0');
    expect(typeKeys('ml', '0330')).toBe('330');
  });

  it('takes a size of four whole digits and no decimal', () => {
    expect(typeKeys('ml', '12345')).toBe('1234');
    expect(typeKeys('ml', '33.3')).toBe('333');
    // On a value still selected the key does nothing, and it stays selected.
    expect(typeKeys('ml', '.')).toBeNull();
  });

  it('deletes one character at a time', () => {
    expect(typeKeys('abv', '4.4<')).toBe('4.');
    expect(typeKeys('abv', '4.4<<')).toBe('4');
    expect(typeKeys('abv', '4.4<<<')).toBe('');
  });
});

describe('parseServingText', () => {
  it('stores a strength as tenths of a percent over 1000', () => {
    expect(parseServingText('abv', '4.4')).toBe(44 / 1000);
    expect(parseServingText('abv', '4.5')).toBe(45 / 1000);
    expect(parseServingText('abv', '4.')).toBe(0.04);
    expect(parseServingText('abv', '0')).toBe(0);
    for (let tenths = 0; tenths <= 960; tenths++) {
      expect(parseServingText('abv', String(tenths / 10))).toBe(tenths / 1000);
    }
  });

  it('is no value while the field is empty', () => {
    expect(parseServingText('abv', '')).toBeUndefined();
    expect(parseServingText('ml', '')).toBeUndefined();
  });

  it('is no value past the limits', () => {
    expect(parseServingText('abv', '96')).toBe(0.96);
    expect(parseServingText('abv', '96.1')).toBeUndefined();
    expect(parseServingText('abv', '99')).toBeUndefined();
    expect(parseServingText('ml', '4')).toBeUndefined();
    expect(parseServingText('ml', '5')).toBe(5);
    expect(parseServingText('ml', '2000')).toBe(2000);
    expect(parseServingText('ml', '2001')).toBeUndefined();
  });
});

describe('servingInputReducer', () => {
  const beer: ServingContext = {
    drinkKey: 'beer',
    latestEntryId: 'a',
    offered: {ml: 500, abv: 0.05},
  };
  type Action = Parameters<typeof servingInputReducer>[1];

  function run(
    actions: Action[],
    from: ServingInputState = INITIAL_SERVING_INPUT,
  ): ServingInputState {
    return actions.reduce(servingInputReducer, from);
  }
  const toggle = (dimension: ServingDimension): Action => ({
    type: 'toggle',
    dimension,
    context: beer,
  });
  const press = (keys: string): Action[] =>
    toKeys(keys).map(key => ({type: 'press', key}));
  const step = (dimension: ServingDimension, direction: -1 | 1): Action => ({
    type: 'step',
    dimension,
    direction,
    context: beer,
  });
  const close: Action = {type: 'close', latestEntryId: 'a'};

  it('applies every key at once', () => {
    const open = run([toggle('abv')]);
    expect(open.pad).toMatchObject({dimension: 'abv', text: null});

    const typed = run(press('4.4'), open);
    expect(getServingOnScreen(typed, beer)).toEqual({ml: 500, abv: 0.044});
    expect(isTypedTextUnfinished(typed.pad)).toBe(false);
  });

  it('keeps the last valid serving behind an unfinished one', () => {
    const past = run([toggle('abv'), ...press('99')]);
    expect(isTypedTextUnfinished(past.pad)).toBe(true);
    expect(isTypedTextOutOfRange(past.pad)).toBe(true);
    expect(getServingOnScreen(past, beer).abv).toBe(0.09);

    const empty = run([toggle('abv'), ...press('<')]);
    expect(isTypedTextUnfinished(empty.pad)).toBe(true);
    expect(isTypedTextOutOfRange(empty.pad)).toBe(false);
    expect(getServingOnScreen(empty, beer).abv).toBe(0.05);
  });

  it('goes back to the value it opened on when closed unfinished', () => {
    for (const keys of ['99', '44<<', '<']) {
      const closed = run([toggle('abv'), ...press(keys), close]);
      expect(closed.pad).toBeNull();
      expect(getServingOnScreen(closed, beer)).toEqual({ml: 500, abv: 0.05});
    }
  });

  it('keeps a finished value when closed', () => {
    const closed = run([toggle('ml'), ...press('440'), close]);
    expect(getServingOnScreen(closed, beer)).toEqual({ml: 440, abv: 0.05});
  });

  it('closes on the same field and moves to the other one', () => {
    expect(run([toggle('abv'), toggle('abv')]).pad).toBeNull();

    // The strength was left past its limit, so it goes back on the way.
    const moved = run([toggle('abv'), ...press('99'), toggle('ml')]);
    expect(moved.pad).toMatchObject({
      dimension: 'ml',
      text: null,
      openedOn: 500,
    });
    expect(getServingOnScreen(moved, beer)).toEqual({ml: 500, abv: 0.05});
  });

  it('steps from what is typed and selects the result', () => {
    const up = run([toggle('abv'), ...press('4.4'), step('abv', 1)]);
    expect(getServingOnScreen(up, beer).abv).toBe(0.045);
    expect(up.pad?.text).toBeNull();

    const down = run([toggle('abv'), ...press('4.4'), step('abv', -1)]);
    expect(getServingOnScreen(down, beer).abv).toBe(0.04);
  });

  it('steps from the value the pad opened on when what is typed is none', () => {
    const past = run([toggle('abv'), ...press('99'), step('abv', 1)]);
    expect(getServingOnScreen(past, beer).abv).toBe(0.055);
    const empty = run([toggle('abv'), ...press('<'), step('abv', -1)]);
    expect(getServingOnScreen(empty, beer).abv).toBe(0.045);
  });

  it('leaves what is typed alone when the other value steps', () => {
    const stepped = run([toggle('abv'), ...press('99'), step('ml', -1)]);
    expect(stepped.pad?.text).toBe('99');
    expect(getServingOnScreen(run([close], stepped), beer)).toEqual({
      ml: 400,
      abv: 0.05,
    });
  });

  it('sets a value typed before and leaves the pad open', () => {
    const state = run([
      toggle('abv'),
      ...press('99'),
      {type: 'set', value: 0.044},
    ]);
    expect(state.pad?.text).toBeNull();
    expect(getServingOnScreen(state, beer)).toEqual({ml: 500, abv: 0.044});
  });

  it('leaves nothing behind when it closes on the serving it opened on', () => {
    // An edit of the latest drink keeps its id: only the offer changes.
    const edited = {...beer, offered: {ml: 330, abv: 0.07}};
    const untouched: Action[][] = [
      [toggle('abv'), close],
      [toggle('abv'), toggle('abv')],
      [toggle('abv'), toggle('ml'), close],
      [toggle('abv'), ...press('99'), close],
      [toggle('abv'), ...press('4.4<<<5'), close],
      [toggle('abv'), step('abv', 1), step('abv', -1), close],
    ];
    for (const actions of untouched) {
      const closed = run(actions);
      expect(closed).toEqual(INITIAL_SERVING_INPUT);
      expect(getServingOnScreen(closed, edited)).toEqual(edited.offered);
    }
  });

  it('keeps an earlier change when a later pad changes nothing', () => {
    const set = run([toggle('abv'), ...press('4.4'), close]);
    const again = run([toggle('ml'), close], set);
    expect(getServingOnScreen(again, beer)).toEqual({ml: 500, abv: 0.044});
  });

  it('counts a change made before the pad moved to the other field', () => {
    const closed = run([toggle('abv'), ...press('4.4'), toggle('ml'), close]);
    expect(getServingOnScreen(closed, beer)).toEqual({ml: 500, abv: 0.044});
  });

  it('follows the session again once another drink of the type is in it', () => {
    const later = {
      ...beer,
      latestEntryId: 'b',
      offered: {ml: 330, abv: 0.05},
    };
    const stepped = run([step('ml', -1)]);
    expect(getServingOnScreen(stepped, beer).ml).toBe(400);
    expect(getServingOnScreen(stepped, later).ml).toBe(330);

    // Not while a serving is being typed: that one stays on screen, and is
    // still there once the pad closes.
    const typed = run([toggle('abv'), ...press('4.4')]);
    expect(getServingOnScreen(typed, later)).toEqual({ml: 500, abv: 0.044});
    const closed = run([{type: 'close', latestEntryId: 'b'}], typed);
    expect(getServingOnScreen(closed, later)).toEqual({ml: 500, abv: 0.044});
  });
});

describe('openServingDraft', () => {
  const own = {ml: 450, abv: 0.044};
  const {context, input} = openServingDraft({id: 'a', key: 'beer'}, own);
  const close = {type: 'close', latestEntryId: context.latestEntryId} as const;

  it('starts from the serving of the drink, with its strength selected', () => {
    expect(getServingOnScreen(input, context)).toEqual(own);
    expect(input.pad).toMatchObject({dimension: 'abv', text: null});
    expect(isTypedTextUnfinished(input.pad)).toBe(false);
  });

  it('is on that serving again once the pad closes with nothing typed', () => {
    const closed = servingInputReducer(input, close);
    expect(closed.pad).toBeNull();
    expect(getServingOnScreen(closed, context)).toEqual(own);
  });

  it('keeps what was typed once the pad closes', () => {
    const typed = toKeys('5.2').reduce(
      (state, key) => servingInputReducer(state, {type: 'press', key}),
      input,
    );
    const closed = servingInputReducer(typed, close);
    expect(getServingOnScreen(closed, context)).toEqual({ml: 450, abv: 0.052});
  });
});

describe('getServingValueFormat', () => {
  const read = (
    strings: Pick<typeof en, 'liveSessionScreen'>,
    dimension: ServingDimension,
  ) =>
    getServingValueFormat(dimension, ((
      path: string,
      params: {ml: number; abv: number},
    ) =>
      path === 'liveSessionScreen.servingVolume'
        ? strings.liveSessionScreen.servingVolume(params)
        : strings.liveSessionScreen.servingStrength(params)) as Translate);

  it("reads the unit and the decimal mark from the language's own strings", () => {
    expect(read(en, 'ml')).toMatchObject({before: '', after: '\u00a0ml'});
    expect(read(en, 'abv')).toEqual({before: '', after: '%', decimalMark: '.'});
    expect(read(csCz, 'abv')).toMatchObject({after: '\u00a0%'});
  });

  it('names the decimal key after the mark it shows', () => {
    // Czech has a word for either: "čárka" is a comma and "tečka" a dot.
    expect(csCz.liveSessionScreen.decimalPoint).toBe(
      read(csCz, 'abv').decimalMark === ','
        ? 'Desetinná čárka'
        : 'Desetinná tečka',
    );
  });

  it('types the mark the finished value is shown with', () => {
    const withComma = getServingValueFormat(
      'abv',
      ((_path: string, {abv}: {abv: number}) =>
        `${String(abv).replace('.', ',')} %`) as Translate,
    );
    expect(withComma.decimalMark).toBe(',');
  });
});
