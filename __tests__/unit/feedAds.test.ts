/**
 * Where our own ads go in the Home feed (docs/premium.md, 4): never first, last
 * or side by side, never beside the friend suggestions, never on or above the
 * screen, and next to the same sessions whatever comes in on top.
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
import {
  isSuggestionsRow,
  withSuggestionsRow,
} from '@components/SessionFeed/suggestionsRow';
import type {PlusAdId} from '@libs/Plus/plan';
import type {FeedEntry, SessionFeedItem} from '@libs/SessionFeed';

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
  rows.map(row => {
    if (isFeedAd(row)) {
      return row.adSlot.id;
    }
    return 'sessionId' in row ? row.sessionId : row.joinedID;
  });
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
    const items = makeFeed(7);
    const rows = placeFeedAds(items, add(items, [3, 5]));
    expect(read(rows)).toEqual([
      's7',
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
    const slots = add(items, [1, 3, 5, 7]);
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
    const items = makeItems(7, 6, 5, 4, 3, 2, 1);
    const slots = add(items, [3, 5]);
    const left = items.filter(({sessionId}) => !/s[43]/.test(sessionId));
    expect(read(placeFeedAds(left, slots))).toEqual([
      's7',
      's6',
      's5',
      'ad_free',
      's2',
      's1',
    ]);
  });
});

describe('the place of the friend suggestions', () => {
  const readHome = (items: SessionFeedItem[], slots: FeedAdSlot[]) =>
    withSuggestionsRow(placeFeedAds(items, slots), true).map(row =>
      isSuggestionsRow(row) ? 'suggestions' : read([row]).at(0),
    );

  it('is never next to an ad, also when the plan asks for it', () => {
    const items = makeFeed(20);
    const slots = add(items, [2, 14]);
    const home = readHome(items, slots);
    expect(home.slice(0, 6)).toEqual([
      's20',
      's19',
      'suggestions',
      's18',
      'ad_free',
      's17',
    ]);
    // The next one keeps its distance from the one that went down.
    expect(home.indexOf('palette') - home.indexOf('ad_free')).toBe(13);
  });

  it('stays free as sessions above an ad are deleted', () => {
    const items = makeFeed(8);
    const slots = add(items, [4]);
    expect(readHome(items, slots).indexOf('ad_free')).toBe(5);
    expect(readHome(items.slice(1), slots).slice(0, 5)).toEqual([
      's7',
      's6',
      'suggestions',
      's5',
      'ad_free',
    ]);
    expect(readHome(items.slice(2), slots).slice(0, 5)).toEqual([
      's6',
      's5',
      'suggestions',
      's4',
      'ad_free',
    ]);
    expect(readHome(items.slice(3), slots).slice(0, 4)).toEqual([
      's5',
      'ad_free',
      's4',
      'suggestions',
    ]);
  });

  it('leaves no ad where there is no session for it to go above', () => {
    const items = makeFeed(3);
    expect(add(items, [2])).toEqual([]);
    // Below the ad there was a session, and it was deleted.
    const slots = add(makeFeed(4), [3]);
    expect(readHome(makeFeed(4).slice(1), slots)).toEqual([
      's3',
      's2',
      'suggestions',
      's1',
    ]);
  });
});

describe('a feed that changes', () => {
  it('keeps an ad between the same sessions when new ones come in', () => {
    const items = makeFeed(4);
    const slots = add(items, [3]);
    const newer = [...makeItems(9, 8), ...items];
    expect(add(newer, [3], slots)).toBe(slots);
    expect(read(placeFeedAds(newer, slots))).toEqual([
      's9',
      's8',
      's4',
      's3',
      's2',
      'ad_free',
      's1',
    ]);
  });

  it('keeps an ad where it is when the session above it is deleted', () => {
    const items = makeFeed(6);
    const slots = add(items, [4]);
    const left = items.filter(({sessionId}) => sessionId !== 's3');
    expect(read(placeFeedAds(left, slots))).toEqual([
      's6',
      's5',
      's4',
      'ad_free',
      's2',
      's1',
    ]);
  });

  it('keeps the distance between two when the next page comes in', () => {
    const items = makeFeed(4);
    const slots = add(items, [3]);
    const newer = [...makeItems(9), ...items, ...makeItems(0.5, 0.4, 0.3)];
    const next = add(newer, [3, 6], slots);
    expect(read(placeFeedAds(newer, next))).toEqual([
      's9',
      's4',
      's3',
      's2',
      'ad_free',
      's1',
      's0.5',
      's0.4',
      'palette',
      's0.3',
    ]);
  });
});

describe('what is on the screen', () => {
  it('gets no ad where somebody is looking or has been', () => {
    const items = makeFeed(8);
    // The row the first one would take is the last one that shows.
    expect(add(items, [3], [], 3)).toEqual([]);
    const slots = add(items, [3, 5], [], 3);
    expect(read(placeFeedAds(items, slots)).indexOf('palette')).toBe(5);
    expect(slots.map(({index}) => index)).toEqual([1]);
    expect(add(items, [3], [], 2)).toHaveLength(1);
  });

  it('counts the ads above when it works out what is below', () => {
    const items = makeFeed(8);
    const first = add(items, [3]);
    // With one ad above it, the second one's row is the eighth.
    expect(add(items, [3, 6], first, 7)).toBe(first);
    expect(add(items, [3, 6], first, 6)).toHaveLength(2);
  });

  it('knows which ads were passed', () => {
    const items = makeFeed(8);
    const slots = add(items, [3, 6]);
    expect(getPassedFeedAds(items, slots, 7)).toBe(slots);
    expect(getPassedFeedAds(items, slots, 3)).toEqual([slots.at(0)]);
    expect(getPassedFeedAds(items, slots, 2)).toEqual([]);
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

it('takes sessions had together for one card', () => {
  const [newer, older, ...rest] = makeFeed(6);
  const joined: FeedEntry = {
    joinedID: 'link',
    // The user's own comes first on the card, however early it started.
    parts: [older, newer].map(item => ({...item, joinedID: 'link'})),
  };
  const entries: FeedEntry[] = [joined, ...rest];
  const slots = addFeedAds(
    entries,
    [],
    {ids: IDS, positions: [1]},
    NOTHING_VISIBLE,
  );
  // It follows the latest started of them, which is where the card stands.
  expect(slots.map(({after}) => after.sessionId)).toEqual(['s6']);
  const rows = placeFeedAds(entries, slots);
  expect(rows.map(isFeedAd)).toEqual([false, true, false, false, false, false]);
  expect(getFeedRowKey(joined)).toBe('joined_link');
  expect(
    isSameFeed(entries, [
      {...joined, parts: [...joined.parts].reverse()},
      ...rest,
    ]),
  ).toBe(true);
});
