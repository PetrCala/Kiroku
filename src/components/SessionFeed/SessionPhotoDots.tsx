import React from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';

/** At most this many dots. Past it the row slides along with the swipe. */
const MAX_DOTS = 5;
const OTHER_DOT_OPACITY = 0.5;

type PhotoDot = {
  /** The photo it stands for */
  index: number;

  isCurrent: boolean;

  /** An outer dot with more photos beyond it, drawn smaller */
  isSmall: boolean;
};

/**
 * The dots for `count` photos with `current` on screen: one for each up to
 * five, otherwise five that keep the current one in the middle, except near
 * either end. None for a single photo.
 */
function getPhotoDots(count: number, current: number): PhotoDot[] {
  if (count < 2) {
    return [];
  }
  const shown = Math.min(count, MAX_DOTS);
  const start = Math.min(
    Math.max(current - Math.floor(MAX_DOTS / 2), 0),
    count - shown,
  );
  return Array.from({length: shown}, (_, slot) => {
    const index = start + slot;
    return {
      index,
      isCurrent: index === current,
      isSmall:
        (slot === 0 && start > 0) ||
        (slot === shown - 1 && start + shown < count),
    };
  });
}

type SessionPhotoDotsProps = {
  /** How many photos there are */
  count: number;

  /** The one on screen */
  current: number;

  style?: StyleProp<ViewStyle>;

  testID?: string;
};

/**
 * A row of dots that says a session has several photos before anyone swipes
 * (docs/session-feed.md, 8.4). It lies on the photo above the number, in white
 * like everything else there, and lets touches through. The count beside the
 * photo says the same to a screen reader, so the dots are hidden from one.
 */
function SessionPhotoDots({
  count,
  current,
  style,
  testID,
}: SessionPhotoDotsProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const dots = getPhotoDots(count, current);
  if (dots.length === 0) {
    return null;
  }
  const otherColor = StyleUtils.getColorWithOpacity(
    theme.white,
    OTHER_DOT_OPACITY,
  );

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[styles.sessionPhotoDots, styles.pointerEventsNone, style]}
      testID={testID}>
      {dots.map(({index, isCurrent, isSmall}) => (
        <View
          key={index}
          style={[
            styles.sessionPhotoDot,
            StyleUtils.getBackgroundColorStyle(
              isCurrent ? theme.white : otherColor,
            ),
            isSmall && styles.sessionPhotoDotSmall,
          ]}
          testID={isCurrent ? 'session-photo-dot-current' : 'session-photo-dot'}
        />
      ))}
    </View>
  );
}

SessionPhotoDots.displayName = 'SessionPhotoDots';

export default SessionPhotoDots;
export {getPhotoDots, MAX_DOTS};
export type {PhotoDot};
