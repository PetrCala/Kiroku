import type {ReactElement} from 'react';

type SwipeBackThroughPagerProps = {
  /** Whether the pager is at its first page, with nothing to go back to in it */
  isAtStart: boolean;

  /** The scroll view that pages sideways */
  children: ReactElement;
};

export default SwipeBackThroughPagerProps;
