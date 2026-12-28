import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {ReactNode, Ref} from 'react';
import type {LayoutChangeEvent, View, ViewStyle} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import useStyleUtils from '@hooks/useStyleUtils';
import {GLIDE_CONFIG} from './feedArrival';

type FeedGlide = {
  /** The keys of the list's rows, in their order */
  keys: string[];

  /** Whether a row that moves now glides to its new place */
  isOn: boolean;

  /**
   * The rows that don't, because the way would take them across a row which
   * stays (`getCrossingCards`). They fade in where they go.
   */
  crossed: ReadonlySet<string> | undefined;
};

const FeedGlideContext = createContext<FeedGlide>({
  keys: [],
  isOn: false,
  crossed: undefined,
});

/** What the list gives every cell (`CellRendererComponent`). */
type SessionFeedCellProps = {
  /** The list measures the cell through it */
  ref?: Ref<View>;

  /** Where the list puts the cell: `top` is the row's place */
  style: ViewStyle;

  /** Which row the cell holds now. It holds another one as the list scrolls */
  index: number;

  onLayout?: (event: LayoutChangeEvent) => void;

  children?: ReactNode;
};

/**
 * A cell of the Home feed, which glides when its row is moved while a session
 * arrives (see `feedArrival`).
 *
 * The list moves a row by changing `top`, in one frame. A transform set from
 * here would reach the screen a frame later than that, so the row would jump
 * and come back. Instead the cell takes the move out of `top` in the same
 * render, which leaves the row where it was, and the transform then carries it
 * over. The two stay as they are afterwards: what `top` is short of, the
 * transform adds, for as long as the cell lives.
 */
function SessionFeedCell({
  ref,
  style,
  index,
  onLayout,
  children,
}: SessionFeedCellProps) {
  const StyleUtils = useStyleUtils();
  const {keys, isOn, crossed} = useContext(FeedGlideContext);
  const rowKey = keys.at(index);
  const top = typeof style.top === 'number' ? style.top : 0;

  // What the cell last held and where, and how much of the row's way is left
  // to the transform. Adjusted during render, so that `top` never shows a move
  // that is to be glided.
  const [held, setHeld] = useState({rowKey, top, carried: 0});
  let {carried} = held;
  if (held.rowKey !== rowKey || held.top !== top) {
    const isSameRow = rowKey !== undefined && held.rowKey === rowKey;
    if (isOn && isSameRow && !crossed?.has(rowKey)) {
      carried += top - held.top;
    }
    setHeld({rowKey, top, carried});
  }

  const offset = useSharedValue(carried);
  const glidedTo = useRef(carried);
  useLayoutEffect(() => {
    if (glidedTo.current === carried) {
      return;
    }
    glidedTo.current = carried;
    offset.set(withTiming(carried, GLIDE_CONFIG));
  }, [carried, offset]);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{translateY: offset.get()}],
  }));

  return (
    <Animated.View
      ref={ref}
      onLayout={onLayout}
      style={[style, StyleUtils.getTop(top - carried), animatedStyle]}>
      {children}
    </Animated.View>
  );
}

SessionFeedCell.displayName = 'SessionFeedCell';

export default SessionFeedCell;
export {FeedGlideContext};
export type {FeedGlide, SessionFeedCellProps};
