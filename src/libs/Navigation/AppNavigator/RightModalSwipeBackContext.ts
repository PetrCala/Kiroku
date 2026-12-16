import React from 'react';
import type {GestureHandlerRefContext} from '@react-navigation/stack';

type SwipeBackRef = React.ContextType<typeof GestureHandlerRefContext>;

/**
 * The pan of the right-hand modal's card: the swipe that goes back home.
 *
 * The stack's own `useGestureHandlerRef` gives the nearest card's pan, which
 * inside a modal is the inner stack's card, not the one that swipes the whole
 * modal away. The right-hand modal navigator reads it from just inside that
 * card and passes it down here, so a screen can let its own swipes run
 * alongside it.
 */
const RightModalSwipeBackContext = React.createContext<SwipeBackRef>(null);

export default RightModalSwipeBackContext;
export type {SwipeBackRef};
