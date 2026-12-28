/**
 * The session replay's timeline and frames (docs/session-replay.md, 2 and 4).
 * What this pins down: how long a play is, when each block lands, what the
 * number and the drink counts read at a moment, that the last step is the
 * settled block to the digit, how far a block has grown, how much of the strip
 * shows, and which nights have nothing to play.
 */
import {MAX_SINGLE_DRINK_BLOCKS} from '@libs/SessionNumbers';
import type {SessionNumbers} from '@libs/SessionNumbers';
import {
  getBlockGrowth,
  getRevealedShare,
  getSessionReplayFrame,
  getSessionReplayTimeline,
  isSameSessionReplayFrame,
} from '@libs/SessionReplay';
import type {SessionReplayTimeline} from '@libs/SessionReplay';
import CONST from '@src/CONST';
import {beers, night} from '../../utils/sessionNights';
import type {NightDrink} from '../../utils/sessionNights';

const {GROW} = CONST.SESSION_REPLAY;
/** The prototype's page opening, which the spec counts its seconds from. */
const OPEN = 300;

function timelineOf(numbers: SessionNumbers): SessionReplayTimeline {
  const timeline = getSessionReplayTimeline(numbers);
  if (!timeline) {
    throw new Error('This night should have a play.');
  }
  return timeline;
}

describe('getSessionReplayTimeline', () => {
  it.each([
    [3, 640, 0.94],
    [8, 1040, 1.34],
    [13, 1400, 1.7],
    [20, 1400, 1.7],
  ])(
    'plays %i blocks in %i ms, at rest %f s after the tap',
    (blocks, duration, secondsAfterTap) => {
      const timeline = timelineOf(beers(blocks));

      expect(timeline.duration).toBe(duration);
      expect(timeline.steps).toHaveLength(blocks);
      expect((OPEN + timeline.duration) / 1000).toBeCloseTo(secondsAfterTap, 9);
    },
  );

  it.each([3, 8, 13, 30])(
    'lands block i of %i at i / (n - 1) of the play less one landing',
    blocks => {
      const {duration, steps} = timelineOf(beers(blocks));

      steps.forEach((step, index) => {
        expect(step.at).toBeCloseTo(
          (index / (blocks - 1)) * (duration - GROW),
          9,
        );
      });
      // The first starts with the play, the last has landed when it ends.
      expect(steps.at(0)?.at).toBe(0);
      expect(steps.at(-1)?.at).toBe(duration - GROW);
    },
  );

  it('has nothing to play for fewer than two blocks', () => {
    expect(getSessionReplayTimeline(night([]))).toBeUndefined();
    expect(getSessionReplayTimeline(beers(1))).toBeUndefined();
    // Two drinks, one of which counts nothing and so has no block.
    expect(
      getSessionReplayTimeline(night([['beer'], ['other']])),
    ).toBeUndefined();
    expect(getSessionReplayTimeline(beers(2))).toBeDefined();
  });

  it('has nothing to play for a blackout', () => {
    const numbers = night([['beer'], ['beer'], ['beer']], {blackout: true});

    expect(numbers.drinkBlocks).toHaveLength(3);
    expect(getSessionReplayTimeline(numbers)).toBeUndefined();
  });

  it('counts the units up block by block', () => {
    // 1, 1.5, 3, 4 and 4.5: a night that settles on a half shows the halves.
    const {steps} = timelineOf(
      night([['beer'], ['small_beer'], ['cocktail'], ['beer'], ['small_beer']]),
    );

    expect(steps.map(step => step.units)).toEqual([1, 1.5, 3, 4, 4.5]);
  });

  it('ends on the session own number, whatever the blocks float to', () => {
    // Ten drinks of 1.2 units add up to 11.999..., and the session says 12.
    const numbers = night(Array.from({length: 10}, (): NightDrink => ['wine']));
    const {steps} = timelineOf(numbers);

    expect(
      numbers.drinkBlocks.reduce((sum, block) => sum + block.units, 0),
    ).not.toBe(12);
    expect(numbers.units).toBe(12);
    // On the way to a whole number the steps are whole (1.2 is 1, 3.6 is 4).
    expect(steps.map(step => step.units)).toEqual([
      1, 2, 4, 5, 6, 7, 8, 10, 11, 12,
    ]);
    expect(steps.at(-1)?.units).toBe(numbers.units);
  });

  it('brings a type in with its first block and counts it up with each', () => {
    const numbers = night([
      ['beer'],
      ['wine'],
      ['beer'],
      ['strong_shot'],
      ['beer'],
    ]);
    const {steps} = timelineOf(numbers);

    // In the order of `drinkCounts`: beer, wine, strong shot.
    expect(numbers.drinkCounts.map(({key}) => key)).toEqual([
      'beer',
      'wine',
      'strong_shot',
    ]);
    expect(steps.map(step => step.counts)).toEqual([
      [1, 0, 0],
      [1, 1, 0],
      [2, 1, 0],
      [2, 1, 1],
      [3, 1, 1],
    ]);
  });

  it('counts a fraction of a drink as the step it is', () => {
    const numbers = night([['beer', 2.5]]);
    const {steps} = timelineOf(numbers);

    expect(steps.map(step => step.units)).toEqual([1, 2, 2.5]);
    expect(steps.map(step => step.counts)).toEqual([[1], [2], [2.5]]);
  });

  it('ends on the session own counts, whatever the pieces float to', () => {
    // 0.1 and 0.2 of a beer make 0.30000000000000004 of one.
    const numbers = night([['beer', 0.1], ['beer', 0.2], ['wine']]);
    const {steps} = timelineOf(numbers);
    const settled = numbers.drinkCounts.map(({count}) => count);

    expect(settled[0]).not.toBe(0.3);
    expect(steps.map(step => step.counts.at(0))).toEqual([
      0.1,
      0.3,
      settled[0],
    ]);
    expect(steps.at(-1)?.counts).toEqual(settled);
  });

  it('brings a drink without a block in with the next block, or the last', () => {
    const numbers = night([['other'], ['beer'], ['beer'], ['other', 2]]);
    const {steps} = timelineOf(numbers);

    // beer, other
    expect(numbers.drinkCounts).toEqual([
      {key: 'beer', count: 2},
      {key: 'other', count: 3},
    ]);
    expect(steps.map(step => step.counts)).toEqual([
      [1, 1],
      [2, 3],
    ]);
  });

  it('plays the merged blocks of a night past 48 drinks', () => {
    const numbers = beers(MAX_SINGLE_DRINK_BLOCKS + 12);
    const {duration, steps} = timelineOf(numbers);

    // Green up to 5 units, yellow up to 10, then orange: three blocks.
    expect(numbers.drinkBlocks).toHaveLength(3);
    expect(duration).toBe(640);
    expect(steps.map(step => step.units)).toEqual([5, 10, 60]);
    expect(steps.map(step => step.counts)).toEqual([[5], [10], [60]]);
  });

  it('takes the moments it is given instead of an even pace', () => {
    const numbers = beers(4);
    const lands = [0, 45, 90, 560];

    expect(
      getSessionReplayTimeline(numbers, lands)?.steps.map(step => step.at),
    ).toEqual(lands);
    // One moment for each block, or none of them count.
    expect(
      getSessionReplayTimeline(numbers, [0, 45])?.steps.map(step => step.at),
    ).toEqual(timelineOf(numbers).steps.map(step => step.at));
  });

  it('shows the counts whole when the numbers do not say what a block is', () => {
    const {blockDrinks, ...numbers} = beers(3);

    expect(blockDrinks).toHaveLength(3);
    expect(timelineOf(numbers).steps.map(step => step.counts)).toEqual([
      [3],
      [3],
      [3],
    ]);
  });
});

describe('getSessionReplayFrame', () => {
  const numbers = night([['beer'], ['wine'], ['beer']]);
  const timeline = timelineOf(numbers);
  // Three blocks in 640 ms: they land at 0, 250 and 500.

  it('is empty until the first block starts to land', () => {
    expect(getSessionReplayFrame(0, timeline)).toEqual({
      landed: 0,
      units: 0,
      counts: [0, 0],
    });
    expect(getSessionReplayFrame(-50, timeline).landed).toBe(0);
  });

  it('reads the number and the counts of the last block that has started', () => {
    expect(getSessionReplayFrame(1, timeline)).toEqual({
      landed: 1,
      units: 1,
      counts: [1, 0],
    });
    // A block has started once its moment has passed, not at it.
    expect(getSessionReplayFrame(250, timeline).landed).toBe(1);
    expect(getSessionReplayFrame(251, timeline)).toEqual({
      landed: 2,
      units: 2.2,
      counts: [1, 1],
    });
    expect(getSessionReplayFrame(501, timeline)).toEqual({
      landed: 3,
      units: 3.2,
      counts: [2, 1],
    });
  });

  it.each([640, 641, 5000])('is the settled block %i ms in', time => {
    expect(getSessionReplayFrame(time, timeline)).toEqual({
      landed: numbers.drinkBlocks.length,
      units: numbers.units,
      counts: numbers.drinkCounts.map(({count}) => count),
    });
  });

  it('says how many blocks have started to land', () => {
    expect(
      [0, 1, 250, 251, 500, 501, 640].map(
        time => getSessionReplayFrame(time, timeline).landed,
      ),
    ).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });

  it('stays the settled block however far past the end the clock stands', () => {
    // A block at rest keeps its clock at the longest a play can be.
    expect(
      getSessionReplayFrame(CONST.SESSION_REPLAY.PLAY_MAX, timeline),
    ).toEqual(getSessionReplayFrame(640, timeline));
  });
});

describe('isSameSessionReplayFrame', () => {
  const timeline = timelineOf(night([['beer'], ['wine'], ['beer']]));
  const at = (time: number) => getSessionReplayFrame(time, timeline);

  it('holds between two blocks, and for the empty frame', () => {
    expect(isSameSessionReplayFrame(at(1), at(250))).toBe(true);
    expect(isSameSessionReplayFrame(at(-5), at(0))).toBe(true);
    expect(isSameSessionReplayFrame(at(501), at(640))).toBe(true);
  });

  it('ends when a block starts to land', () => {
    expect(isSameSessionReplayFrame(at(0), at(1))).toBe(false);
    expect(isSameSessionReplayFrame(at(250), at(251))).toBe(false);
  });

  it('tells two nights apart that have as many blocks', () => {
    // The same three blocks landed, and another number on them.
    const other = timelineOf(night([['beer'], ['wine'], ['wine']]));
    const settled = getSessionReplayFrame(640, other);

    expect(settled.landed).toBe(at(640).landed);
    expect(isSameSessionReplayFrame(at(640), settled)).toBe(false);
    // Another drink of a type the number doesn't tell apart.
    const counts = {...at(640), counts: [1, 2]};
    expect(isSameSessionReplayFrame(at(640), counts)).toBe(false);
  });
});

describe('the numbers on the way', () => {
  /** How wide a number is written: a figure counts 1, the point less. */
  const widthOf = (value: number) => {
    const text = String(value);
    const figures = text.replace(/\D/g, '').length;
    return figures + (text.length - figures) / 2;
  };
  const unitsOf = (numbers: SessionNumbers) =>
    timelineOf(numbers).steps.map(step => step.units);

  it('have no more decimals than the number they settle on', () => {
    // Five wines of 1.2 units land as 1.2, 2.4, 3.6, 4.8 and 6.
    const wines = night(Array.from({length: 5}, (): NightDrink => ['wine']));

    expect(wines.units).toBe(6);
    expect(unitsOf(wines)).toEqual([1, 2, 4, 5, 6]);
  });

  it('keep the decimals of a number that settles with some', () => {
    // 1, 2.2 and 3.2.
    expect(unitsOf(night([['beer'], ['wine'], ['beer']]))).toEqual([
      1, 2.2, 3.2,
    ]);
  });

  it('round a half up', () => {
    // 1, 2, 3 and 3.5 on the way to 5.
    const numbers = night([
      ['beer'],
      ['beer'],
      ['beer'],
      ['small_beer'],
      ['wine', 1.25],
    ]);

    // The wine is a whole one and a quarter of one: 4.7, then 5.
    expect(numbers.units).toBe(5);
    expect(unitsOf(numbers)).toEqual([1, 2, 3, 4, 5, 5]);
  });

  it('never go back, and never pass the settled number', () => {
    // Nine beers and a half, a beer, a beer, a small one: 9.5, 10.5, 11.5, 12.
    const numbers = night([['beer', 9.5], ['beer'], ['beer'], ['small_beer']]);
    const units = unitsOf(numbers);

    expect(numbers.units).toBe(12);
    expect(units.slice(-5)).toEqual([9, 10, 11, 12, 12]);
    units.forEach((value, index) => {
      expect(value).toBeGreaterThanOrEqual(index === 0 ? 0 : units[index - 1]);
      expect(value).toBeLessThanOrEqual(numbers.units);
    });
  });

  it('are never written wider than the settled number, nor is any count', () => {
    const nights: SessionNumbers[] = [
      night(Array.from({length: 5}, (): NightDrink => ['wine'])),
      night([['beer', 9.5], ['beer'], ['beer'], ['small_beer']]),
      night([['beer', 3.5], ['wine'], ['beer'], ['small_beer']]),
      night([['beer', 0.5], ['beer', 0.5], ['wine', 2.25], ['beer']]),
      night([['small_beer'], ['small_beer'], ['wine', 12]]),
      beers(16),
    ];

    nights.forEach(numbers => {
      const settledCounts = numbers.drinkCounts.map(({count}) => count);
      timelineOf(numbers).steps.forEach(step => {
        expect(widthOf(step.units)).toBeLessThanOrEqual(widthOf(numbers.units));
        step.counts.forEach((count, type) => {
          expect(count).toBeLessThanOrEqual(settledCounts[type]);
          expect(widthOf(count)).toBeLessThanOrEqual(
            widthOf(settledCounts[type]),
          );
        });
      });
    });
  });

  it('write a count on the way to a whole one whole', () => {
    // Half a beer, half a beer: the count reads 1 and stays 1.
    const numbers = night([['beer', 0.5], ['beer', 0.5], ['wine']]);

    expect(numbers.drinkCounts.at(0)).toEqual({key: 'beer', count: 1});
    expect(timelineOf(numbers).steps.map(step => step.counts.at(0))).toEqual([
      1, 1, 1,
    ]);
  });
});

describe('getBlockGrowth', () => {
  const timeline = timelineOf(beers(3));

  it('grows a block from its moment over one landing, easing out', () => {
    // The second block lands at 250.
    expect(getBlockGrowth(0, timeline, 1)).toBe(0);
    expect(getBlockGrowth(250, timeline, 1)).toBe(0);
    expect(getBlockGrowth(250 + GROW / 2, timeline, 1)).toBeCloseTo(0.875, 9);
    expect(getBlockGrowth(250 + GROW, timeline, 1)).toBe(1);
    expect(getBlockGrowth(600, timeline, 1)).toBe(1);
    // Faster at first than at the end.
    expect(getBlockGrowth(250 + GROW / 4, timeline, 1)).toBeGreaterThan(0.25);
  });

  it('has every block whole when the play ends', () => {
    [0, 1, 2].forEach(index => {
      expect(getBlockGrowth(timeline.duration, timeline, index)).toBe(1);
    });
  });

  it('leaves a block the timeline does not know whole', () => {
    expect(getBlockGrowth(0, timeline, 7)).toBe(1);
  });
});

describe('getRevealedShare', () => {
  it('goes from nothing to all the blocks hold, and never back', () => {
    const numbers = beers(8);
    const timeline = timelineOf(numbers);
    // Eight units of the twelve that fill the strip.
    const shares = numbers.drinkBlocks.map(block => block.units / 12);

    expect(getRevealedShare(0, timeline, shares)).toBe(0);
    let previous = 0;
    for (let time = 0; time <= timeline.duration; time += 10) {
      const revealed = getRevealedShare(time, timeline, shares);
      expect(revealed).toBeGreaterThanOrEqual(previous);
      previous = revealed;
    }
    expect(
      getRevealedShare(timeline.duration - 0.001, timeline, shares),
    ).toBeCloseTo(8 / 12, 6);
  });

  it('is each block share times how far that block has grown', () => {
    const timeline = timelineOf(beers(3));
    const shares = [0.25, 0.25, 0.25];

    // 320 ms in: the first has landed, the second is half way, the third waits.
    expect(getRevealedShare(250 + GROW / 2, timeline, shares)).toBeCloseTo(
      0.25 + 0.25 * 0.875,
      9,
    );
  });

  it('is the whole strip once the play has ended, the empty part too', () => {
    const numbers = beers(8);
    const timeline = timelineOf(numbers);
    const shares = numbers.drinkBlocks.map(block => block.units / 12);

    expect(getRevealedShare(timeline.duration, timeline, shares)).toBe(1);
    expect(
      getRevealedShare(CONST.SESSION_REPLAY.PLAY_MAX, timeline, shares),
    ).toBe(1);
  });

  it('never passes the whole strip, whatever the shares float to', () => {
    const numbers = beers(12);
    const timeline = timelineOf(numbers);
    const shares = numbers.drinkBlocks.map(() => 1 / 12 + 1e-12);

    expect(
      getRevealedShare(timeline.duration - 0.001, timeline, shares),
    ).toBeLessThanOrEqual(1);
  });
});
