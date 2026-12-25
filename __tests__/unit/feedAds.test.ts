/**
 * Where our own ads go in the Home feed (docs/premium.md, 4): never first, last
 * or side by side, never on or above the screen, and next to the same sessions
 * whatever comes in on top.
 */
import {
  addFeedAds,
  getFeedRowKey,
  getPassedFeedAds,
  isFeedAd,
  isSameFeed,
  placeFeedAds,
} from '@components/SessionFeed/feedAds';
import type {FeedAdSlot, FeedRow} from '@components/SessionFeed/feedAds';
import type {PlusAdId} from '@libs/Plus/plan';
import type {SessionFeedItem} from '@libs/SessionFeed';

const NOTHING_VISIBLE = -1;
const IDS: PlusAdId[] = ['ad_free', 'palette', 'coin'];

/** Sessions from the newest down, named after when they started. */
const makeItems = (...times: number[]): SessionFeedItem[] =>
  times.map(time => ({
    ownerID: 'ann',
    sessionId: `s${time}`,
    isOwn: false,
    session: {start_time: time},
  }));
const makeFeed = (count: number) =>
  makeItems(...Array.from({length: count}, (_item, index) => count - index));

const read = (rows: FeedRow[]) =>
  rows.map(row => (isFeedAd(row) ? row.adSlot.id : row.sessionId));
const add = (
  items: SessionFeedItem[],
  positions: number[],
  slots: FeedAdSlot[] = [],
  lastVisibleRow = NOTHING_VISIBLE,
) => addFeedAds(items, slots, {ids: IDS, positions}, lastVisibleRow);

describe('placing ads', () => {
  it('hands back the very same list without ads', () => {
    const items = makeFeed(3);
    expect(placeFeedAds(items, [])).toBe(items);
  });

  it('puts each at its place, with a key of its own', () => {
    const items = makeFeed(6);
    const rows = placeFeedAds(items, add(items, [2, 4]));
    expect(read(rows)).toEqual([
      's6',
      's5',
      'ad_free',
      's4',
      's3',
      'palette',
      's2',
      's1',
    ]);
    expect(new Set(rows.map(getFeedRowKey)).size).toBe(rows.length);
  });

  it('starts again with the first ad once all were used', () => {
    const items = makeFeed(9);
    const slots = add(items, [2, 4, 6, 8]);
    expect(slots.map(({id}) => id)).toEqual([...IDS, 'ad_free']);
  });

  it('is never first or last', () => {
    const items = makeFeed(4);
    expect(add(items, [0, 4, 9])).toEqual([]);
    const slots = add(items, [3]);
    expect(slots).toHaveLength(1);
    // The session under it, or all above it, are gone.
    expect(read(placeFeedAds(items.slice(0, 3), slots))).toEqual([
      's4',
      's3',
      's2',
    ]);
    expect(read(placeFeedAds(items.slice(3), slots))).toEqual(['s1']);
  });

  it('never has two side by side', () => {
    const items = makeItems(6, 5, 4, 3, 2, 1);
    const slots = add(items, [2, 4]);
    const left = items.filter(({sessionId}) => !/s[43]/.test(sessionId));
    expect(read(placeFeedAds(left, slots))).toEqual([
      's6',
      's5',
      'ad_free',
      's2',
      's1',
    ]);
  });
});

describe('a feed that changes', () => {
  it('keeps an ad between the same sessions when new ones come in', () => {
    const items = makeFeed(4);
    const slots = add(items, [2]);
    const newer = [...makeItems(9, 8), ...items];
    expect(add(newer, [2], slots)).toBe(slots);
    expect(read(placeFeedAds(newer, slots))).toEqual([
      's9',
      's8',
      's4',
      's3',
      'ad_free',
      's2',
      's1',
    ]);
  });

  it('keeps an ad where it is when the session above it is deleted', () => {
    const items = makeFeed(5);
    const slots = add(items, [3]);
    const left = items.filter(({sessionId}) => sessionId !== 's3');
    expect(read(placeFeedAds(left, slots))).toEqual([
      's5',
      's4',
      'ad_free',
      's2',
      's1',
    ]);
  });

  it('keeps the distance between two when the next page comes in', () => {
    const items = makeFeed(4);
    const slots = add(items, [2]);
    const newer = [...makeItems(9), ...items, ...makeItems(0.5, 0.4, 0.3)];
    const next = add(newer, [2, 5], slots);
    expect(read(placeFeedAds(newer, next))).toEqual([
      's9',
      's4',
      's3',
      'ad_free',
      's2',
      's1',
      's0.5',
      'palette',
      's0.4',
      's0.3',
    ]);
  });
});

describe('what is on the screen', () => {
  it('gets no ad where somebody is looking or has been', () => {
    const items = makeFeed(8);
    // The row the first one would take is the last one that shows.
    expect(add(items, [2], [], 2)).toEqual([]);
    const slots = add(items, [2, 5], [], 2);
    expect(read(placeFeedAds(items, slots)).indexOf('palette')).toBe(5);
    expect(slots.map(({index}) => index)).toEqual([1]);
    expect(add(items, [2], [], 1)).toHaveLength(1);
  });

  it('counts the ads above when it works out what is below', () => {
    const items = makeFeed(8);
    const first = add(items, [2]);
    // With one ad above it, the second one's row is the seventh.
    expect(add(items, [2, 5], first, 6)).toBe(first);
    expect(add(items, [2, 5], first, 5)).toHaveLength(2);
  });

  it('knows which ads were passed', () => {
    const items = makeFeed(8);
    const slots = add(items, [2, 5]);
    expect(getPassedFeedAds(items, slots, 7)).toBe(slots);
    expect(getPassedFeedAds(items, slots, 2)).toEqual([slots.at(0)]);
    expect(getPassedFeedAds(items, slots, 1)).toEqual([]);
  });
});

it('knows the same sessions in a new list', () => {
  const items = makeFeed(3);
  expect(isSameFeed(items, items)).toBe(true);
  expect(isSameFeed(items, makeFeed(3))).toBe(true);
  expect(isSameFeed(items, makeFeed(4))).toBe(false);
  expect(isSameFeed(items, makeItems(3, 2, 0))).toBe(false);
  expect(isSameFeed([], [])).toBe(true);
});
