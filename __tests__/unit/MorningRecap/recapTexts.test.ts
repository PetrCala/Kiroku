/**
 * What the recap says about a night, in both languages: the labels under the
 * clock, the questions, the lists of the summary and the line in words.
 */
import type {LocaleContextProps} from '@components/LocaleContextProvider';
import getLineModel from '@components/MorningRecap/recapLineModel';
import {
  getAddedLines,
  getCueTexts,
  getEndParams,
  getLineLabel,
  getQuestionTitle,
} from '@components/MorningRecap/recapTexts';
import {getWalkNight, startWalk} from '@components/MorningRecap/recapWalk';
import * as Localize from '@libs/Localize';
import {
  createDraft,
  placeAdded,
  planRecap,
  recapEnd,
  withDrink,
} from '@libs/MorningRecap';
import type {RecapPlan} from '@libs/MorningRecap';
import CONST from '@src/CONST';
import type {DrinkKey} from '@src/types/onyx';
import {buildNight, SAMPLE_NIGHTS} from '../../utils/morningRecapNights';
import type {SampleNight} from '../../utils/morningRecapNights';

type Translate = LocaleContextProps['translate'];

const en: Translate = (key, ...params) =>
  Localize.translate(CONST.LOCALES.EN, key, ...params);
const cs: Translate = (key, ...params) =>
  Localize.translate(CONST.LOCALES.CS_CZ, key, ...params);

function getPlan({night}: SampleNight): RecapPlan {
  const plan = planRecap(night, undefined);
  if (!plan) {
    throw new Error('The sample night has drinks');
  }
  return plan;
}

/** A night with drinks added under its questions: `[question, type]`. */
function addTo(sample: SampleNight, drinks: Array<[number, DrinkKey]>) {
  const plan = getPlan(sample);
  const draft = drinks.reduce(
    (current, [index, key], count) =>
      withDrink(current, {
        id: `added-${count}`,
        key,
        question: plan.questions[index],
      }),
    createDraft(sample.sessionId),
  );
  const placed = placeAdded(plan, draft.added, sample.now);
  return {plan, placed, end: recapEnd(plan, placed)};
}

const {fiveDrinks, oneBeer, oneLateDrink, typedInAtOnce, closeGroups} =
  SAMPLE_NIGHTS;

describe('under the clock', () => {
  const say = (sample: SampleNight, translate: Translate, addedCount = 0) => {
    const plan = getPlan(sample);
    const {label, line} = getCueTexts(
      plan,
      startWalk(getWalkNight(plan)),
      addedCount,
      translate,
    );
    return [label, line];
  };

  it.each<[string, SampleNight, number, string[], string[]]>([
    [
      'the first of several',
      fiveDrinks,
      0,
      ['Your first beer', '5 drinks logged'],
      ['Vaše první pivo', '5 zaznamenaných drinků'],
    ],
    [
      'the first, once something was added',
      fiveDrinks,
      2,
      ['Your first beer', '5 drinks logged, 2 added'],
      ['Vaše první pivo', '5 zaznamenaných drinků, 2 přidané'],
    ],
    [
      'the only one',
      oneBeer,
      0,
      ['One beer', 'The only drink you logged.'],
      ['Jedno pivo', 'Jediný zaznamenaný drink.'],
    ],
    [
      'the only one, once something was added',
      oneBeer,
      1,
      ['One beer', '1 drink logged, 1 added'],
      ['Jedno pivo', '1 zaznamenaný drink, 1 přidaný'],
    ],
    [
      'the only one, not a beer',
      oneLateDrink,
      0,
      ['One cocktail', 'The only drink you logged.'],
      ['Jeden koktejl', 'Jediný zaznamenaný drink.'],
    ],
    [
      'everything logged at once',
      typedInAtOnce,
      0,
      ['3 beers, a wine and a strong shot', 'All you logged.'],
      ['3 piva, víno a velký panák', 'To je vše, co máte zaznamenané.'],
    ],
    [
      'a first group of several',
      closeGroups,
      0,
      ['3 beers', '9 drinks logged'],
      ['3 piva', '9 zaznamenaných drinků'],
    ],
  ])('says %s', (_, sample, addedCount, english, czech) => {
    expect(say(sample, en, addedCount)).toEqual(english);
    expect(say(sample, cs, addedCount)).toEqual(czech);
  });

  it('says where in the night it is while it plays', () => {
    const single = getPlan(fiveDrinks);
    const playing = {
      ...startWalk(getWalkNight(single)),
      group: 1,
      playing: {fromGroup: 0, toGroup: 2, toStep: 1},
    };
    expect(getCueTexts(single, playing, 0, en)).toEqual({
      label: 'A beer',
      line: 'Drink 2 of 5 you logged.',
    });
    expect(getCueTexts(single, playing, 0, cs)).toEqual({
      label: 'Pivo',
      line: '2. drink z 5 zaznamenaných.',
    });

    const groups = getPlan(closeGroups);
    expect(getCueTexts(groups, playing, 0, en)).toEqual({
      label: '3 beers',
      line: 'Drinks 4 to 6 of 9 you logged.',
    });
    expect(getCueTexts(groups, playing, 0, cs)).toEqual({
      label: '3 piva',
      line: '4. až 6. drink z 9 zaznamenaných.',
    });
  });

  it('names a drink without a type last', () => {
    const night = buildNight({
      drinks: ['21:00 other', '21:00 beer', '21:01 other'],
    });
    expect(say(night, en)[0]).toBe('A beer and 2 other drinks');
    expect(say(night, cs)[0]).toBe('Pivo a 2 jiné drinky');
    const alone = buildNight({drinks: ['21:00 other']});
    expect(say(alone, en)[0]).toBe('One drink');
    expect(say(alone, cs)[0]).toBe('Jeden drink');
  });
});

describe('the questions', () => {
  const ask = (sample: SampleNight, translate: Translate) => {
    const plan = getPlan(sample);
    return plan.questions.map(question =>
      getQuestionTitle(plan, question, translate),
    );
  };

  it('asks about the gaps and the time after the last drink', () => {
    expect(ask(fiveDrinks, en)).toEqual([
      'Anything between 21:00\u00A0and\u00A022:55?',
      'And after 23:50?',
    ]);
    expect(ask(fiveDrinks, cs)).toEqual([
      'Něco mezi 21:00\u00A0a\u00A022:55?',
      'A po 23:50?',
    ]);
  });

  it('asks only what came after when there was one moment', () => {
    expect(ask(typedInAtOnce, en)).toEqual(['What came after 21:05?']);
    expect(ask(typedInAtOnce, cs)).toEqual(['Co bylo po 21:05?']);
  });
});

describe('the summary', () => {
  it('has a line for each stretch, with rough times', () => {
    const {plan, placed, end} = addTo(fiveDrinks, [
      [1, 'beer'],
      [0, 'wine'],
      [1, 'wine'],
    ]);
    expect(getAddedLines(plan, placed, en)).toEqual([
      '1 wine about 22:00',
      '1 beer, 1 wine about 00:35 and 01:20',
    ]);
    expect(getAddedLines(plan, placed, cs)).toEqual([
      '1 víno asi ve 22:00',
      '1 pivo, 1 víno asi v 00:35 a 01:20',
    ]);
    expect(en('morningRecap.summary.saving', getEndParams(plan, end))).toBe(
      'Saving ends the session about 01:20, not now.',
    );
    expect(cs('morningRecap.summary.saving', getEndParams(plan, end))).toBe(
      'Po uložení bude konec relace asi v 01:20, ne teď.',
    );
  });

  it('gives a range for more than three', () => {
    const {plan, placed} = addTo(fiveDrinks, [
      [1, 'beer'],
      [1, 'beer'],
      [1, 'beer'],
      [1, 'beer'],
    ]);
    expect(getAddedLines(plan, placed, en)).toEqual([
      '4 beers about 00:35 to 02:50',
    ]);
    expect(getAddedLines(plan, placed, cs)).toEqual([
      '4 piva asi od 00:35 do 02:50',
    ]);
  });

  it('says an exact end without "about"', () => {
    const {plan, end} = addTo(fiveDrinks, []);
    const params = getEndParams(plan, end);
    expect(en('morningRecap.summary.endsAt', params)).toBe(
      '23:50, with your last drink',
    );
    expect(cs('morningRecap.summary.endsAt', params)).toBe(
      've 23:50, s posledním drinkem',
    );
    expect(en('morningRecap.summary.saving', params)).toBe(
      'Saving ends the session at 23:50, not now.',
    );
  });
});

describe('a night joined with others meanwhile', () => {
  it('is said to go on', () => {
    expect(en('morningRecap.ended.joined')).toBe(
      'Others can add drinks to this session now',
    );
    expect(en('morningRecap.ended.stillRunning')).toContain('still running');
    expect(cs('morningRecap.ended.joined')).toBe(
      'Do této relace teď mohou přidávat drinky i ostatní',
    );
    expect(cs('morningRecap.ended.stillRunning')).toContain('pořád běží');
  });
});

describe('the line in words', () => {
  const describeLine = (step: number, translate: Translate) => {
    const {plan, placed, end} = addTo(fiveDrinks, [[1, 'beer']]);
    const model = getLineModel(
      plan,
      placed,
      end,
      startWalk(getWalkNight(plan), step),
      fiveDrinks.now,
    );
    return getLineLabel(plan, model, end, translate);
  };

  it('does not name the drinks still to come', () => {
    expect(describeLine(1, en)).toBe(
      'The evening: 19:35 beer, 20:15 beer, 21:00 wine, 22:55 a logged drink, 23:50 a logged drink, about 00:35 beer, added today',
    );
  });

  it('says when the night ends once that is on the line', () => {
    expect(describeLine(2, en)).toBe(
      'The evening: 19:35 beer, 20:15 beer, 21:00 wine, 22:55 wine, 23:50 strong shot, about 00:35 beer, added today. Ends about 00:35',
    );
    expect(describeLine(2, cs)).toBe(
      'Průběh večera: 19:35 pivo, 20:15 pivo, 21:00 víno, 22:55 víno, 23:50 velký panák, asi v 00:35 pivo, přidáno dnes. Konec asi v 00:35',
    );
  });
});
