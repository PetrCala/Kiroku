import {
  checkRecapDrink,
  createDraft,
  getDraftStep,
  getRecapNight,
  getSummaryStep,
  isRecapNightRunning,
  planRecap,
  withDrink,
  withDrinksFromOtherTabs,
  withoutDrink,
  withStep,
} from '@libs/MorningRecap';
import type {DrinksToUnits, RecapDrink, RecapQuestion} from '@src/types/onyx';
import type SessionEntries from '@src/types/onyx/SessionEntries';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';
import {SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

const {night, sessionId} = SAMPLE_NIGHTS.oneBeer;
const QUESTION: RecapQuestion = {type: 'after', from: night.start_time};
const UNITS: DrinksToUnits = {
  small_beer: 0.5,
  beer: 1,
  cocktail: 1.5,
  other: 1,
  strong_shot: 1,
  weak_shot: 0,
  wine: 1,
};

function drink(id: string, key: RecapDrink['key'] = 'beer'): RecapDrink {
  return {id, key, question: QUESTION};
}

describe('the changes to a draft', () => {
  it('add, take back and go on, and leave the draft before alone', () => {
    const empty = createDraft(sessionId);
    const two = withDrink(withDrink(empty, drink('a')), drink('b', 'wine'));
    expect(empty.added).toEqual([]);
    expect(two.added.map(({id}) => id)).toEqual(['a', 'b']);

    const one = withoutDrink(two, 'a');
    expect(one.added.map(({id}) => id)).toEqual(['b']);
    expect(one.takenBack).toEqual(['a']);
    expect(two.takenBack).toEqual([]);

    expect(withStep(one, 2)).toEqual({...one, step: 2});
  });

  it('ignore a second tap on a token that is gone', () => {
    const draft = withoutDrink(
      withDrink(createDraft(sessionId), drink('a')),
      'a',
    );
    expect(withoutDrink(draft, 'a')).toBe(draft);
  });

  it('never leave the user past the summary', () => {
    const plan = planRecap(night, undefined);
    if (!plan) {
      throw new Error('Nothing is logged in this night');
    }
    expect(getSummaryStep(plan)).toBe(2);
    const draft = createDraft(sessionId);
    expect(getDraftStep(plan, withStep(draft, 1))).toBe(1);
    expect(getDraftStep(plan, withStep(draft, 4))).toBe(2);
  });
});

describe('whether a drink fits', () => {
  const empty = createDraft(sessionId);
  const full = (count: number, key: RecapDrink['key'] = 'beer') => ({
    ...empty,
    added: Array.from({length: count}, (_, index) => drink(`d${index}`, key)),
  });

  it('counts what is logged and what was added, up to 99 units', () => {
    // One beer is logged.
    expect(checkRecapDrink(night, full(97), 'beer', UNITS)).toBe('ok');
    expect(checkRecapDrink(night, full(98), 'beer', UNITS)).toBe('full');
    expect(checkRecapDrink(night, full(97), 'cocktail', UNITS)).toBe('full');
    expect(
      checkRecapDrink(night, full(195, 'small_beer'), 'small_beer', UNITS),
    ).toBe('ok');
    expect(
      checkRecapDrink(night, full(196, 'small_beer'), 'small_beer', UNITS),
    ).toBe('full');
  });

  it('counts a drink once that an earlier try got into the session', () => {
    const [entry] = Object.values(night.entries ?? {});
    const written = {...night, entries: {...night.entries, d0: entry}};
    expect(checkRecapDrink(written, full(97), 'beer', UNITS)).toBe('ok');
    expect(checkRecapDrink(written, full(98), 'beer', UNITS)).toBe('full');
  });

  it('turns down a type that is worth nothing, or is not known yet', () => {
    expect(checkRecapDrink(night, empty, 'weak_shot', UNITS)).toBe('no-units');
    expect(checkRecapDrink(night, empty, 'beer', undefined)).toBe('no-units');
  });
});

describe('the two copies put together', () => {
  const [[id, entry]] = Object.entries(night.entries ?? {});
  const other: SessionEntry = {...entry, key: 'wine'};

  function combine(stored: SessionEntries, live: SessionEntries) {
    return getRecapNight(
      {
        stored: {[sessionId]: {...night, entries: stored}},
        live: {...night, entries: live},
      },
      sessionId,
    )?.entries;
  }

  it('have the drinks of either', () => {
    expect(combine({[id]: entry, a: other}, {[id]: entry, b: other})).toEqual({
      [id]: entry,
      a: other,
      b: other,
    });
  });

  it('have the newer version of a drink, wherever it is', () => {
    const edited = {...entry, count: 2, edited_at: entry.created_at + 5};
    const later = {...entry, count: 3, edited_at: entry.created_at + 9};
    expect(combine({[id]: edited}, {[id]: entry})).toEqual({[id]: edited});
    expect(combine({[id]: entry}, {[id]: edited})).toEqual({[id]: edited});
    expect(combine({[id]: later}, {[id]: edited})).toEqual({[id]: later});
    expect(combine({[id]: edited}, {[id]: later})).toEqual({[id]: later});
  });

  it('keep a removed drink removed, however late the other version is', () => {
    const removed = {...entry, deleted: true as const, edited_at: 5};
    const edited = {...entry, count: 2, edited_at: entry.created_at + 5};
    expect(combine({[id]: removed}, {[id]: edited})).toEqual({[id]: removed});
    expect(combine({[id]: edited}, {[id]: removed})).toEqual({[id]: removed});
  });

  it('take everything but the drinks from the stored one', () => {
    const combined = getRecapNight(
      {
        stored: {
          [sessionId]: {...night, name: 'New name', visibility: 'private'},
        },
        live: {...night, name: 'Old name'},
      },
      sessionId,
    );
    expect(combined).toMatchObject({name: 'New name', visibility: 'private'});
  });

  it('are nothing without a stored copy, or with only a piece of one', () => {
    expect(getRecapNight({stored: {}, live: night}, sessionId)).toBeUndefined();
    expect(
      getRecapNight(
        {
          stored: {
            [sessionId]: {
              ...night,
              start_time: undefined as unknown as number,
            },
          },
          live: night,
        },
        sessionId,
      ),
    ).toBeUndefined();
  });

  it('leave out the live copy of another session', () => {
    const live = {...night, id: 'another', entries: {b: other}};
    const sessions = {stored: {[sessionId]: night}, live};
    expect(getRecapNight(sessions, sessionId)?.entries).toEqual(night.entries);
    expect(isRecapNightRunning(sessions, sessionId)).toBe(false);
  });

  describe('of the live copy, with what the tabs of a browser share', () => {
    const live = {...night, entries: {[id]: entry, a: other}};

    it('have the drinks of either, and the rest from the live one', () => {
      const buffer = {
        ...night,
        start_time: night.start_time - 5,
        entries: {[id]: entry, b: other},
      };
      expect(withDrinksFromOtherTabs(live, buffer)).toEqual({
        ...live,
        entries: {[id]: entry, a: other, b: other},
      });
    });

    it('go by this tab when neither version is newer', () => {
      const behind = {...live, entries: {[id]: {...entry, count: 7}}};
      expect(withDrinksFromOtherTabs(live, behind)).toEqual(live);
    });

    it('are only the live ones when the buffer is empty or another session’s', () => {
      const another = {...night, id: 'another', entries: {b: other}};
      expect(withDrinksFromOtherTabs(live, undefined)).toBe(live);
      expect(withDrinksFromOtherTabs(live, another)).toBe(live);
      expect(withDrinksFromOtherTabs(undefined, live)).toBeUndefined();
      // A live session can lack its id, and then an empty buffer is no match.
      const nameless = {...live, id: undefined};
      expect(withDrinksFromOtherTabs(nameless, undefined)).toBe(nameless);
    });
  });
});
