/**
 * Which added drinks don't fit in the session when the recap is saved or left,
 * and that the rest does without them.
 */
import getMisfits from '@components/MorningRecap/recapMisfits';
import {createDraft, withDrink, withoutDrink} from '@libs/MorningRecap';
import type {
  DrinkKey,
  DrinksToUnits,
  RecapDraft,
  RecapQuestion,
} from '@src/types/onyx';
import {buildNight} from '../../utils/morningRecapNights';

const UNITS: DrinksToUnits = {
  small_beer: 0.5,
  beer: 1,
  wine: 1,
  weak_shot: 0.5,
  strong_shot: 1,
  cocktail: 1.5,
  other: 1,
};

/** So many beers within an hour, and then a recap with these drinks added after them. */
function getNight(beerCount: number, keys: DrinkKey[]) {
  const {night, sessionId} = buildNight({
    drinks: Array.from(
      {length: beerCount},
      (_, index) => `21:${String(index % 60).padStart(2, '0')} beer`,
    ),
  });
  const question: RecapQuestion = {type: 'after', from: night.start_time};
  const draft = keys.reduce<RecapDraft>(
    (current, key, index) =>
      withDrink(current, {id: `new-${index}`, key, question}),
    createDraft(sessionId),
  );
  return {night, draft};
}

const getIds = (drinks: Array<{id: string}>) => drinks.map(({id}) => id);

describe('getMisfits', () => {
  it('finds nothing while everything fits', () => {
    const {night, draft} = getNight(97, ['beer', 'wine']);
    expect(getMisfits(night, draft, UNITS)).toEqual({
      drinks: [],
      hasTooMany: false,
      hasNoUnits: false,
    });
  });

  it('finds the drinks over the limit, and keeps the ones before them', () => {
    const {night, draft} = getNight(97, ['beer', 'wine', 'beer', 'beer']);
    const misfits = getMisfits(night, draft, UNITS);
    expect(getIds(misfits.drinks)).toEqual(['new-2', 'new-3']);
    expect(misfits).toMatchObject({hasTooMany: true, hasNoUnits: false});
  });

  it('lets a smaller drink in after one that was too much', () => {
    const {night, draft} = getNight(98, ['cocktail', 'beer']);
    expect(getIds(getMisfits(night, draft, UNITS).drinks)).toEqual(['new-0']);
  });

  it('finds the types counted as 0 units, and leaves their room to the rest', () => {
    const {night, draft} = getNight(98, ['wine', 'beer', 'wine']);
    const misfits = getMisfits(night, draft, {...UNITS, wine: 0});
    expect(getIds(misfits.drinks)).toEqual(['new-0', 'new-2']);
    expect(misfits).toMatchObject({hasTooMany: false, hasNoUnits: true});
  });

  it('leaves out a drink that an earlier try already put into the session', () => {
    const {night, draft} = getNight(97, ['beer', 'beer', 'beer']);
    const {entries} = night;
    const [first] = Object.values(entries ?? {});
    const savedId = 'new-0';
    const halfSaved = {...night, entries: {...entries, [savedId]: first}};
    expect(getIds(getMisfits(halfSaved, draft, UNITS).drinks)).toEqual([
      'new-2',
    ]);
  });

  it('finds nothing more once they are taken back', () => {
    const {night, draft} = getNight(98, ['wine', 'beer', 'cocktail', 'beer']);
    const units = {...UNITS, wine: 0};
    const {drinks} = getMisfits(night, draft, units);
    expect(getIds(drinks)).toEqual(['new-0', 'new-2', 'new-3']);
    const rest = getIds(drinks).reduce(withoutDrink, draft);
    expect(getIds(rest.added)).toEqual(['new-1']);
    expect(getMisfits(night, rest, units).drinks).toEqual([]);
  });

  it('blames no drink before the units are known', () => {
    const {night, draft} = getNight(99, ['beer']);
    expect(getMisfits(night, draft, undefined).drinks).toEqual([]);
  });
});
