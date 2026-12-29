/**
 * What counts as a session landing in the Home feed, for which the other cards
 * make room: a card or two among those that were there, in view of the user.
 */
import {
  getCrossingCards,
  getFeedArrival,
  getWaitingCards,
  isFeedTopInView,
  MAX_ARRIVALS,
} from '@components/SessionFeed/feedArrival';
import {
  getHomeRowKey,
  SUGGESTIONS_ROW,
} from '@components/SessionFeed/suggestionsRow';
import type {HomeFeedRow} from '@components/SessionFeed/suggestionsRow';
import type {SessionFeedItem} from '@libs/SessionFeed';

const makeItem = (sessionId: string): SessionFeedItem => ({
  ownerID: 'ann',
  sessionId,
  isOwn: false,
  session: {start_time: 1000},
});

const makeAd = (index: number): HomeFeedRow => ({
  adSlot: {index, id: 'palette', after: makeItem('s1')},
});

const rowsOf = (...sessionIds: string[]): HomeFeedRow[] =>
  sessionIds.map(makeItem);
const keysOf = (rows: HomeFeedRow[]) => rows.map(getHomeRowKey);
const keyOf = (sessionId: string) => getHomeRowKey(makeItem(sessionId));

describe('getFeedArrival', () => {
  it('finds a card that comes above those that were there', () => {
    const before = keysOf(rowsOf('s1', 's2'));
    expect(getFeedArrival(before, rowsOf('s0', 's1', 's2'))).toEqual([
      keyOf('s0'),
    ]);
  });

  it('finds one that comes between two of them', () => {
    const before = keysOf(rowsOf('s1', 's3'));
    expect(getFeedArrival(before, rowsOf('s1', 's2', 's3'))).toEqual([
      keyOf('s2'),
    ]);
  });

  it('takes as many as there is room to make for', () => {
    expect(MAX_ARRIVALS).toBe(2);
    const before = keysOf(rowsOf('s3'));
    expect(getFeedArrival(before, rowsOf('s1', 's2', 's3'))).toEqual([
      keyOf('s1'),
      keyOf('s2'),
    ]);
    expect(
      getFeedArrival(before, rowsOf('s0', 's1', 's2', 's3')),
    ).toBeUndefined();
  });

  it('is nothing on a first load', () => {
    expect(getFeedArrival([], rowsOf('s1', 's2'))).toBeUndefined();
  });

  it('is nothing for a later page, however short', () => {
    const before = keysOf(rowsOf('s1', 's2'));
    expect(getFeedArrival(before, rowsOf('s1', 's2', 's3'))).toBeUndefined();
  });

  it('leaves a later page out of the count', () => {
    const before = keysOf(rowsOf('s1', 's2'));
    expect(
      getFeedArrival(before, rowsOf('s0', 's1', 's2', 's3', 's4', 's5')),
    ).toEqual([keyOf('s0')]);
  });

  it('is nothing when a whole new feed takes the place of the old one', () => {
    const before = keysOf(rowsOf('s1', 's2'));
    expect(getFeedArrival(before, rowsOf('s8', 's9'))).toBeUndefined();
  });

  it('is nothing when rows only go or change places', () => {
    const before = keysOf(rowsOf('s1', 's2', 's3'));
    expect(getFeedArrival(before, rowsOf('s1', 's3'))).toBeUndefined();
    expect(getFeedArrival(before, rowsOf('s2', 's1', 's3'))).toBeUndefined();
  });

  it('takes only sessions: an ad or the suggestions arrive unannounced', () => {
    const before = keysOf(rowsOf('s1', 's2'));
    const [s1, s2] = rowsOf('s1', 's2');
    expect(getFeedArrival(before, [s1, makeAd(0), s2])).toBeUndefined();
    expect(getFeedArrival(before, [s1, SUGGESTIONS_ROW, s2])).toBeUndefined();
    expect(
      getFeedArrival(before, [makeItem('s0'), s1, SUGGESTIONS_ROW, s2]),
    ).toEqual([keyOf('s0')]);
  });
});

// A glide would take these right across a row that stays where it is.
describe('getCrossingCards', () => {
  const [s0, s1, s2, s3] = rowsOf('s0', 's1', 's2', 's3');

  it('finds the card that a new one sends past the friend suggestions', () => {
    const before = keysOf([s1, s2, SUGGESTIONS_ROW, s3]);
    expect(getCrossingCards(before, [s0, s1, SUGGESTIONS_ROW, s2, s3])).toEqual(
      [keyOf('s2')],
    );
  });

  it('finds both when two cards land', () => {
    const before = keysOf([s1, s2, SUGGESTIONS_ROW, s3]);
    expect(
      getCrossingCards(before, [
        makeItem('a'),
        makeItem('b'),
        SUGGESTIONS_ROW,
        s1,
        s2,
        s3,
      ]),
    ).toEqual([keyOf('s1'), keyOf('s2')]);
  });

  it('finds none where the suggestions go down with the cards', () => {
    const before = keysOf([s1, SUGGESTIONS_ROW]);
    expect(getCrossingCards(before, [s0, s1, SUGGESTIONS_ROW])).toEqual([]);
  });

  it('finds none around an ad that stays with the session it follows', () => {
    const before = keysOf([s1, makeAd(0), s2]);
    expect(getCrossingCards(before, [s0, s1, makeAd(0), s2])).toEqual([]);
  });

  it('finds the card that an ad changes places with', () => {
    const before = keysOf([s1, makeAd(0), s2, s3]);
    expect(getCrossingCards(before, [s0, s1, s2, makeAd(0), s3])).toEqual([
      keyOf('s2'),
    ]);
  });

  it('finds none without such a row, or with one that has only just come', () => {
    const before = keysOf([s1, s2, s3]);
    expect(getCrossingCards(before, [s0, s1, s2, s3])).toEqual([]);
    expect(getCrossingCards(before, [s0, s1, SUGGESTIONS_ROW, s2, s3])).toEqual(
      [],
    );
  });
});

describe('getWaitingCards', () => {
  const [s0, s1, s2, s3, s4] = rowsOf('s0', 's1', 's2', 's3', 's4');
  const [a, b] = rowsOf('a', 'b');

  it('has a new card wait for the card that glides out of its place', () => {
    const before = keysOf([s1, s2]);
    expect(
      getWaitingCards(before, keysOf([s0, s1, s2]), [keyOf('s0')]),
    ).toEqual([keyOf('s0')]);
    expect(
      getWaitingCards(before, keysOf([s1, s0, s2]), [keyOf('s0')]),
    ).toEqual([keyOf('s0')]);
  });

  it('has two new cards wait alike', () => {
    expect(
      getWaitingCards(keysOf([s1, s2]), keysOf([a, b, s1, s2]), [
        keyOf('a'),
        keyOf('b'),
      ]),
    ).toEqual([keyOf('a'), keyOf('b')]);
  });

  it('has the card that crosses the friend suggestions wait as well', () => {
    const before = keysOf([s1, s2, SUGGESTIONS_ROW, s3]);
    const now = keysOf([s0, s1, SUGGESTIONS_ROW, s2, s3]);
    expect(getWaitingCards(before, now, [keyOf('s0'), keyOf('s2')])).toEqual([
      keyOf('s0'),
      keyOf('s2'),
    ]);
  });

  // Both cards above the suggestions cross, so nothing glides up there, and
  // new cards that waited would leave the top of the feed empty.
  it('lets new cards start at once where the cards before them crossed', () => {
    const before = keysOf([s1, s2, SUGGESTIONS_ROW, s3, s4]);
    const now = keysOf([a, b, SUGGESTIONS_ROW, s1, s2, s3, s4]);
    const fading = [keyOf('a'), keyOf('b'), keyOf('s1'), keyOf('s2')];
    expect(getWaitingCards(before, now, fading)).toEqual([
      keyOf('s1'),
      keyOf('s2'),
    ]);
  });

  it('has a card wait in a place that another only glides through', () => {
    // s3 goes from the fourth place to the sixth, through where s2 lands.
    const before = keysOf([s1, s2, SUGGESTIONS_ROW, s3]);
    const now = keysOf([a, b, SUGGESTIONS_ROW, s1, s2, s3]);
    const fading = [keyOf('a'), keyOf('b'), keyOf('s1'), keyOf('s2')];
    expect(getWaitingCards(before, now, fading)).toEqual([
      keyOf('s1'),
      keyOf('s2'),
    ]);
  });

  it('lets a card start at once where nothing was, or what was is gone', () => {
    expect(
      getWaitingCards(keysOf([s1]), keysOf([s1, s0]), [keyOf('s0')]),
    ).toEqual([]);
    expect(
      getWaitingCards(keysOf([s1, s2]), keysOf([s0, s2]), [keyOf('s0')]),
    ).toEqual([]);
  });

  it('has a card wait for a row that glides up through its place', () => {
    // s1 and s2 are gone, so s3 goes from the third place to the first.
    const before = keysOf([s1, s2, s3, s4]);
    const now = keysOf([s3, s0, s4]);
    expect(getWaitingCards(before, now, [keyOf('s0')])).toEqual([keyOf('s0')]);
  });

  it('has a card wait for an ad as for any other row', () => {
    const before = keysOf([makeAd(0), s1]);
    const now = keysOf([s0, makeAd(0), s1]);
    expect(getWaitingCards(before, now, [keyOf('s0')])).toEqual([keyOf('s0')]);
  });

  it('has nobody wait when nobody fades in', () => {
    expect(getWaitingCards(keysOf([s1, s2]), keysOf([s2, s1]), [])).toEqual([]);
  });
});

describe('isFeedTopInView', () => {
  it('is in view when the feed starts on the screen', () => {
    expect(isFeedTopInView(0, 300, 600)).toBe(true);
    expect(isFeedTopInView(300, 300, 600)).toBe(true);
    expect(isFeedTopInView(200, 700, 600)).toBe(true);
  });

  it('is out of view when the feed starts below the screen', () => {
    expect(isFeedTopInView(0, 600, 600)).toBe(false);
    expect(isFeedTopInView(0, 900, 600)).toBe(false);
  });

  it('is out of view once the user has scrolled past it', () => {
    expect(isFeedTopInView(301, 300, 600)).toBe(false);
  });

  it('is out of view until the list is measured', () => {
    expect(isFeedTopInView(0, undefined, 600)).toBe(false);
    expect(isFeedTopInView(0, 300, undefined)).toBe(false);
  });
});
