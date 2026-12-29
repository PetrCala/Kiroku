import {useEffect, useState} from 'react';
import {
  ARRIVAL_LIFETIME,
  getCrossingCards,
  getFeedArrival,
  getWaitingCards,
} from './feedArrival';
import {getHomeRowKey} from './suggestionsRow';
import type {HomeFeedRow} from './suggestionsRow';

type FeedArrival = {
  /** The keys of the rows, in their order */
  keys: string[];

  /** The cards that have just arrived, until their highlight is gone */
  fresh: ReadonlySet<string> | undefined;

  /**
   * The cards that the last change took to the other side of a row which
   * stays (`getCrossingCards`). They go there at once and fade in, until the
   * highlight is gone or the rows change again.
   */
  crossed: ReadonlySet<string> | undefined;

  /**
   * Those of the two that the last change had wait before they fade in, as a
   * card was still gliding out of their place (`getWaitingCards`).
   */
  waiting: ReadonlySet<string> | undefined;

  /**
   * How often each card has faded in for one of these two reasons. A row's
   * fade is decided when it mounts, so the count goes into the row's key: the
   * card mounts for each fade and never otherwise.
   */
  fades: ReadonlyMap<string, number>;
};

type FeedArrivalState = FeedArrival & {
  /** Counts the arrivals, so that each one gets its full time */
  count: number;
};

const NO_FADES: ReadonlyMap<string, number> = new Map<string, number>();

function isSameKeys(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

/**
 * Notices a session that lands in the feed while the user is looking at where
 * it goes (see `getFeedArrival`), and remembers it for as long as it shows.
 *
 * @param rows - the list's rows
 * @param isWatching - whether a card that lands now would be seen landing
 */
function useFeedArrival(rows: HomeFeedRow[], isWatching: boolean): FeedArrival {
  const keys = rows.map(getHomeRowKey);
  const [state, setState] = useState<FeedArrivalState>({
    keys,
    fresh: undefined,
    crossed: undefined,
    waiting: undefined,
    fades: NO_FADES,
    count: 0,
  });
  // Adjusted during render (React's pattern for state that follows props): the
  // cards have to know in the render that moves them.
  if (!isSameKeys(state.keys, keys)) {
    const arrived = isWatching ? getFeedArrival(state.keys, rows) : undefined;
    // Whatever moves while a card is new glides, so the same holds for these.
    const isGliding = arrived !== undefined || state.fresh !== undefined;
    const crossed = isGliding ? getCrossingCards(state.keys, rows) : [];
    const faded = [...(arrived ?? []), ...crossed];
    const waiting = getWaitingCards(state.keys, keys, faded);
    setState({
      keys,
      fresh: arrived
        ? new Set([...(state.fresh ?? []), ...arrived])
        : state.fresh,
      crossed: crossed.length > 0 ? new Set(crossed) : undefined,
      waiting: waiting.length > 0 ? new Set(waiting) : undefined,
      fades:
        faded.length > 0
          ? new Map([
              ...state.fades,
              ...faded.map(
                key => [key, (state.fades.get(key) ?? 0) + 1] as const,
              ),
            ])
          : state.fades,
      count: arrived ? state.count + 1 : state.count,
    });
  }

  const {count} = state;
  useEffect(() => {
    if (count === 0) {
      return;
    }
    const timer = setTimeout(
      () =>
        setState(previous => ({
          ...previous,
          fresh: undefined,
          crossed: undefined,
          waiting: undefined,
        })),
      ARRIVAL_LIFETIME,
    );
    return () => clearTimeout(timer);
  }, [count]);

  return {
    keys: state.keys,
    fresh: state.fresh,
    crossed: state.crossed,
    waiting: state.waiting,
    fades: state.fades,
  };
}

export default useFeedArrival;
export type {FeedArrival};
