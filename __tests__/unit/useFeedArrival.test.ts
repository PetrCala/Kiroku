/**
 * The feed's memory of a session that has just landed: who is new for the
 * length of the highlight, and who ever was, which the rows' keys go by.
 */
import {act, renderHook} from '@testing-library/react-native';
import {ARRIVAL_LIFETIME} from '@components/SessionFeed/feedArrival';
import {getHomeRowKey} from '@components/SessionFeed/suggestionsRow';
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
    expect(result.current.known.size).toBe(0);
    expect(result.current.keys).toEqual([keyOf('s1'), keyOf('s2')]);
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
    expect([...view.result.current.known]).toEqual([keyOf('s0')]);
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
    expect(view.result.current.known.size).toBe(0);

    // What came unwatched was there by the next change.
    view.rerender({rows: rowsOf('s0', 's1'), isWatching: true});
    expect(view.result.current.fresh).toBeUndefined();
  });

  it('holds on to its keys while the rows stay the same', () => {
    const view = watch(rowsOf('s1'));
    const {keys} = view.result.current;
    view.rerender({rows: rowsOf('s1'), isWatching: true});
    expect(view.result.current.keys).toBe(keys);
  });
});
