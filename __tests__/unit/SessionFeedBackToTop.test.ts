/** When the feed's button back to the top shows (docs/session-feed.md, 8.2). */
import {AT_TOP, getNextBackToTop} from '@components/SessionFeed/backToTop';
import type {FeedPosition} from '@components/SessionFeed/backToTop';

const SCREEN = 600;
/** Ten screens of feed. */
const LONG_FEED: Omit<FeedPosition, 'offset'> = {
  visibleHeight: SCREEN,
  contentHeight: 10 * SCREEN,
  endHeight: 0,
  isByUser: true,
};

/** Whether it shows after each of these offsets. */
function follow(offsets: number[], feed: Partial<FeedPosition> = {}) {
  let state = AT_TOP;
  return offsets.map(offset => {
    state = getNextBackToTop(state, {...LONG_FEED, ...feed, offset});
    return state.isShown;
  });
}

const isShownAfter = (offsets: number[], feed?: Partial<FeedPosition>) =>
  follow(offsets, feed).at(-1);

describe('it comes', () => {
  it('when the user turns back up from deep in the feed', () => {
    expect(follow([1000, 3000, 2990, 2953, 2952])).toEqual([
      false,
      false,
      false,
      false,
      true,
    ]);
  });

  it('never on the way down', () => {
    expect(follow([600, 1800, 3000, 4200, 5400])).not.toContain(true);
  });

  it('only from three screens down, measured where the user turned', () => {
    expect(isShownAfter([3 * SCREEN - 1, 3 * SCREEN - 100])).toBe(false);
    expect(isShownAfter([3 * SCREEN, 3 * SCREEN - 100])).toBe(true);
  });

  it('for the sum of small moves up, but not for one that is taken back', () => {
    expect(isShownAfter([3000, 2980, 2960, 2940])).toBe(true);
    expect(isShownAfter([3000, 2960, 3000, 2960, 3000, 2960])).toBe(false);
  });
});

describe('it goes', () => {
  const TURNED_BACK = [3000, 2900];

  it('when the user reads on, and not for a small slip', () => {
    expect(follow([...TURNED_BACK, 2923, 2924]).slice(1)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('counts reading on from the highest point since', () => {
    expect(isShownAfter([...TURNED_BACK, 2000, 2023])).toBe(true);
    expect(isShownAfter([...TURNED_BACK, 2000, 2024])).toBe(false);
  });

  it('within a screen of the top, and stays until then', () => {
    expect(isShownAfter([...TURNED_BACK, SCREEN])).toBe(true);
    expect(isShownAfter([...TURNED_BACK, SCREEN - 1])).toBe(false);
  });

  it('and starts over after a visit to the top', () => {
    expect(isShownAfter([...TURNED_BACK, 0, 1000, 700])).toBe(false);
    expect(isShownAfter([...TURNED_BACK, 0, 1900, 1800])).toBe(true);
  });
});

describe('it stays away', () => {
  it.each([
    ['is shorter than the screen', 0.5],
    ['has two screens', 2],
    ['has just under four', 3.99],
  ])('when Home %s', (_name, screens) => {
    const contentHeight = screens * SCREEN;
    const end = Math.max(0, contentHeight - SCREEN);
    expect(
      follow([0, end, end + 80, end, end / 2, 0, -80, 0], {contentHeight}),
    ).not.toContain(true);
  });

  it('while the list springs back from past its end', () => {
    const end = LONG_FEED.contentHeight - SCREEN;
    expect(follow([end, end + 120, end + 60, end])).not.toContain(true);
  });

  it('while the end of the feed offers a way up of its own', () => {
    const end = LONG_FEED.contentHeight - SCREEN;
    const feed = {endHeight: 200};
    expect(isShownAfter([end, end - 199], feed)).toBe(false);
    expect(isShownAfter([end, end - 200], feed)).toBe(true);
  });

  it('when the list moves up without the user', () => {
    expect(follow([3000, 2000, 1000, 0], {isByUser: false})).not.toContain(
      true,
    );
  });

  it('when the feed gets shorter under the user', () => {
    const before = {...LONG_FEED, offset: 5400};
    const state = getNextBackToTop(AT_TOP, before);
    // A card was deleted, so the list ends 300 sooner and moves up by as much.
    const after = getNextBackToTop(state, {
      ...before,
      contentHeight: LONG_FEED.contentHeight - 300,
      offset: 5100,
    });
    expect(after).toEqual({isShown: false, turningPoint: 5100});
  });

  it('before anything is measured', () => {
    expect(isShownAfter([0], {visibleHeight: 0, contentHeight: 0})).toBe(false);
  });
});

it('stays when something else goes on moving the list up', () => {
  const state = {isShown: true, turningPoint: 2900};
  expect(
    getNextBackToTop(state, {...LONG_FEED, offset: 2500, isByUser: false}),
  ).toEqual({isShown: true, turningPoint: 2500});
});
