import {useEffect, useState} from 'react';
import {ARRIVAL_LIFETIME, getFeedArrival} from './feedArrival';
import {getHomeRowKey} from './suggestionsRow';
import type {HomeFeedRow} from './suggestionsRow';

type FeedArrival = {
  /** The keys of the rows, in their order */
  keys: string[];

  /** The cards that have just arrived, until their highlight is gone */
  fresh: ReadonlySet<string> | undefined;

  /**
   * Every card that arrived this way. A row's fade is decided when it mounts,
   * so such a card keeps a key of its own and doesn't mount again later.
   */
  known: ReadonlySet<string>;
};

type FeedArrivalState = FeedArrival & {
  /** Counts the arrivals, so that each one gets its full time */
  count: number;
};

const NO_KEYS: ReadonlySet<string> = new Set<string>();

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
    known: NO_KEYS,
    count: 0,
  });
  // Adjusted during render (React's pattern for state that follows props): the
  // cards have to know in the render that moves them.
  if (!isSameKeys(state.keys, keys)) {
    const arrived = isWatching ? getFeedArrival(state.keys, rows) : undefined;
    setState(
      arrived
        ? {
            keys,
            fresh: new Set([...(state.fresh ?? []), ...arrived]),
            known: new Set([...state.known, ...arrived]),
            count: state.count + 1,
          }
        : {...state, keys},
    );
  }

  const {count} = state;
  useEffect(() => {
    if (count === 0) {
      return;
    }
    const timer = setTimeout(
      () => setState(previous => ({...previous, fresh: undefined})),
      ARRIVAL_LIFETIME,
    );
    return () => clearTimeout(timer);
  }, [count]);

  return {keys: state.keys, fresh: state.fresh, known: state.known};
}

export default useFeedArrival;
export type {FeedArrival};
