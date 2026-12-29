/**
 * The feed's memory of a session that has just landed: who is new for the
 * length of the highlight, who was sent across a row that stays, and how often
 * each card has faded in, which the rows' keys go by.
 */
import {act, renderHook} from '@testing-library/react-native';
import {ARRIVAL_LIFETIME} from '@components/SessionFeed/feedArrival';
import {
  getHomeRowKey,
  SUGGESTIONS_ROW,
} from '@components/SessionFeed/suggestionsRow';
import type {HomeFeedRow} from '@components/SessionFeed/suggestionsRow';
import useFeedArrival from '@components/SessionFeed/useFeedArrival';
import type {SessionFeedItem} from '@libs/SessionFeed';

const makeItem = (sessionId: string): SessionFeedItem => ({
  ownerID: 'ann',
  sessionId,
  isOwn: false,
  session: {start_time: 1000},
});
const rowsOf = (...sessionIds: string[]): HomeFeedRow[] =>
  sessionIds.map(makeItem);
const keyOf = (sessionId: string) => getHomeRowKey(makeItem(sessionId));

type Props = {rows: HomeFeedRow[]; isWatching: boolean};

const watch = (rows: HomeFeedRow[], isWatching = true) =>
  renderHook((props: Props) => useFeedArrival(props.rows, props.isWatching), {
    initialProps: {rows, isWatching},
  });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('useFeedArrival', () => {
  it('has nothing new in the rows it starts with', () => {
    const {result} = watch(rowsOf('s1', 's2'));
    expect(result.current.fresh).toBeUndefined();
    expect(result.current.crossed).toBeUndefined();
    expect(result.current.waiting).toBeUndefined();
    expect(result.current.fades.size).toBe(0);
    expect(result.current.keys).toEqual([keyOf('s1'), keyOf('s2')]);
  });

  it('has the card that lands wait for those that make room, and no longer', () => {
    const view = watch(rowsOf('s1', 's2'));
    view.rerender({rows: rowsOf('s0', 's1', 's2'), isWatching: true});
    expect([...(view.result.current.waiting ?? [])]).toEqual([keyOf('s0')]);

    act(() => jest.advanceTimersByTime(ARRIVAL_LIFETIME));
    expect(view.result.current.waiting).toBeUndefined();
  });

  it('knows a card that lands, in the render that brings it', () => {
    const seen: Array<ReadonlySet<string> | undefined> = [];
    const view = renderHook(
      (props: Props) => {
        const arrival = useFeedArrival(props.rows, props.isWatching);
        if (arrival.keys.length === 3) {
          seen.push(arrival.fresh);
        }
        return arrival;
      },
      {initialProps: {rows: rowsOf('s1', 's2'), isWatching: true}},
    );
    view.rerender({rows: rowsOf('s0', 's1', 's2'), isWatching: true});

    expect([...(view.result.current.fresh ?? [])]).toEqual([keyOf('s0')]);
    // No render had the new rows without saying which of them is new.
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every(fresh => fresh?.has(keyOf('s0')))).toBe(true);
  });

  it('lets it go when its highlight is over, and still knows it', () => {
    const view = watch(rowsOf('s1'));
    view.rerender({rows: rowsOf('s0', 's1'), isWatching: true});

    act(() => jest.advanceTimersByTime(ARRIVAL_LIFETIME - 1));
    expect(view.result.current.fresh?.has(keyOf('s0'))).toBe(true);

    act(() => jest.advanceTimersByTime(1));
    expect(view.result.current.fresh).toBeUndefined();
    expect([...view.result.current.fades]).toEqual([[keyOf('s0'), 1]]);
  });

  it('keeps the first one new when another lands, and gives both full time', () => {
    const view = watch(rowsOf('s2'));
    view.rerender({rows: rowsOf('s1', 's2'), isWatching: true});
    act(() => jest.advanceTimersByTime(ARRIVAL_LIFETIME - 1));
    view.rerender({rows: rowsOf('s0', 's1', 's2'), isWatching: true});
    expect([...(view.result.current.fresh ?? [])]).toEqual([
      keyOf('s1'),
      keyOf('s0'),
    ]);

    act(() => jest.advanceTimersByTime(ARRIVAL_LIFETIME - 1));
    expect(view.result.current.fresh).toBeDefined();
    act(() => jest.advanceTimersByTime(1));
    expect(view.result.current.fresh).toBeUndefined();
  });

  it('stays new through a change that brings nobody', () => {
    const view = watch(rowsOf('s1', 's2'));
    view.rerender({rows: rowsOf('s0', 's1', 's2'), isWatching: true});
    view.rerender({rows: rowsOf('s0', 's1'), isWatching: true});
    expect(view.result.current.fresh?.has(keyOf('s0'))).toBe(true);
    expect(view.result.current.keys).toEqual([keyOf('s0'), keyOf('s1')]);
  });

  it('takes no notice while nobody is watching', () => {
    const view = watch(rowsOf('s1'), false);
    view.rerender({rows: rowsOf('s0', 's1'), isWatching: false});
    expect(view.result.current.fresh).toBeUndefined();
    expect(view.result.current.fades.size).toBe(0);

    // What came unwatched was there by the next change.
    view.rerender({rows: rowsOf('s0', 's1'), isWatching: true});
    expect(view.result.current.fresh).toBeUndefined();
  });

  describe('with the friend suggestions after the second card', () => {
    const [s1, s2, s3] = rowsOf('s1', 's2', 's3');
    const withSuggestions = (...above: string[]): HomeFeedRow[] => {
      const cards = [...rowsOf(...above), s1, s2, s3];
      return [...cards.slice(0, 2), SUGGESTIONS_ROW, ...cards.slice(2)];
    };

    it('has the card that is sent past them fade in as well', () => {
      const view = watch(withSuggestions());
      view.rerender({rows: withSuggestions('s0'), isWatching: true});

      expect([...(view.result.current.fresh ?? [])]).toEqual([keyOf('s0')]);
      expect([...(view.result.current.crossed ?? [])]).toEqual([keyOf('s2')]);
      expect([...view.result.current.fades]).toEqual([
        [keyOf('s0'), 1],
        [keyOf('s2'), 1],
      ]);
      // A card glides out of the place of each.
      expect([...(view.result.current.waiting ?? [])]).toEqual([
        keyOf('s0'),
        keyOf('s2'),
      ]);
    });

    // Both cards above the suggestions cross, so nothing glides up there.
    it('lets two new cards start at once, and has only those sent past wait', () => {
      const view = watch(withSuggestions());
      view.rerender({rows: withSuggestions('a', 'b'), isWatching: true});

      expect([...(view.result.current.fresh ?? [])]).toEqual([
        keyOf('a'),
        keyOf('b'),
      ]);
      expect([...(view.result.current.crossed ?? [])]).toEqual([
        keyOf('s1'),
        keyOf('s2'),
      ]);
      expect([...(view.result.current.waiting ?? [])]).toEqual([
        keyOf('s1'),
        keyOf('s2'),
      ]);
    });

    it('lets that go with the highlight, and counts on from there', () => {
      const view = watch(withSuggestions());
      view.rerender({rows: withSuggestions('s0'), isWatching: true});
      act(() => jest.advanceTimersByTime(ARRIVAL_LIFETIME));
      expect(view.result.current.crossed).toBeUndefined();
      expect(view.result.current.fades.get(keyOf('s2'))).toBe(1);

      // The next one sends the card before it across, and later that one again.
      view.rerender({rows: withSuggestions('a', 's0'), isWatching: true});
      expect([...(view.result.current.crossed ?? [])]).toEqual([keyOf('s1')]);
      expect(view.result.current.fades.get(keyOf('s0'))).toBe(1);
      view.rerender({rows: withSuggestions('b', 'a', 's0'), isWatching: true});
      expect([...(view.result.current.crossed ?? [])]).toEqual([keyOf('s0')]);
      expect(view.result.current.fades.get(keyOf('s0'))).toBe(2);
    });

    it('goes by the last change only', () => {
      const view = watch(withSuggestions());
      view.rerender({rows: withSuggestions('s0'), isWatching: true});
      view.rerender({
        rows: withSuggestions('s0').slice(0, -1),
        isWatching: true,
      });
      expect(view.result.current.crossed).toBeUndefined();
      expect(view.result.current.waiting).toBeUndefined();
      expect(view.result.current.fresh?.has(keyOf('s0'))).toBe(true);
    });

    it('has nobody fade in for a change that nothing glides for', () => {
      const view = watch(withSuggestions(), false);
      view.rerender({rows: withSuggestions('s0'), isWatching: false});
      expect(view.result.current.crossed).toBeUndefined();
      expect(view.result.current.fades.size).toBe(0);
    });
  });

  it('holds on to its keys while the rows stay the same', () => {
    const view = watch(rowsOf('s1'));
    const {keys} = view.result.current;
    view.rerender({rows: rowsOf('s1'), isWatching: true});
    expect(view.result.current.keys).toBe(keys);
  });
});
