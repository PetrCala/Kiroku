import React from 'react';
import type {ReactNode} from 'react';
import {Platform} from 'react-native';
import Animated, {useAnimatedStyle} from 'react-native-reanimated';
import type {SharedValue} from 'react-native-reanimated';
import useThemeStyles from '@hooks/useThemeStyles';
import {getPageOffset} from './sessionTabPosition';
import type {PagePair} from './sessionTabPosition';

const IS_WEB = Platform.OS === 'web';

type SessionTabPanelProps = {
  /** The tab's place among the tabs */
  page: number;

  /** Whether it's the tab on screen, and the one for screen readers */
  isInFront: boolean;

  /** Where the pager is, and how wide */
  place: {
    position: SharedValue<number>;
    crossing: SharedValue<PagePair | null>;
    width: SharedValue<number>;
  };

  children: ReactNode;

  testID?: string;
};

/** What one tab holds, moved to where the pager (`SessionTabPager`) has it. */
function SessionTabPanel({
  page,
  isInFront,
  place: {position, crossing, width},
  children,
  testID,
}: SessionTabPanelProps) {
  const styles = useThemeStyles();
  // On web a panel out of sight could still be reached with the Tab key, and
  // the browser would scroll it into view. `visibility` takes it out of reach.
  const panelStyle = useAnimatedStyle(() => {
    const offset = getPageOffset(page, position.get(), crossing.get());
    const isInSight = Math.abs(offset) < 1;
    return {
      opacity: isInSight ? 1 : 0,
      transform: [{translateX: offset * width.get()}],
      ...(IS_WEB && {visibility: isInSight ? 'visible' : 'hidden'}),
    };
  });

  return (
    <Animated.View
      aria-hidden={!isInFront}
      style={[styles.sessionTabPanel, panelStyle]}
      testID={testID}>
      {children}
    </Animated.View>
  );
}

SessionTabPanel.displayName = 'SessionTabPanel';

export default SessionTabPanel;
