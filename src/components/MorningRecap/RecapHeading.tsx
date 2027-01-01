import React, {useEffect, useRef} from 'react';
import type {
  // eslint-disable-next-line no-restricted-imports -- only the type of a ref to the app's own Text
  Text as RNText,
  StyleProp,
  TextStyle,
} from 'react-native';
import {AccessibilityInfo} from 'react-native';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import DomUtils from '@libs/DomUtils';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';

/**
 * A step fades in, and what can't be seen yet doesn't get the focus. By then it
 * can, unless the browser is busy, so it's asked for a few more times there.
 */
const FOCUS_DELAY_MS = 200;
const FOCUS_RETRY_MS = 100;
const MAX_FOCUS_TRIES = 5;

type RecapHeadingProps = {
  children: string;
  style?: StyleProp<TextStyle>;

  /** What a screen reader says, when it's more than the text */
  accessibilityLabel?: string;

  /** Whether the focus comes here when the heading appears, or once this is set */
  shouldTakeFocus: boolean;

  /** Any other value than before asks for the focus again */
  focusKey?: number;

  testID?: string;
};

/**
 * What a step of the recap says first. A new step puts new things on the whole
 * screen, so the focus goes to its heading and a screen reader starts there.
 */
function RecapHeading({
  children,
  style,
  accessibilityLabel,
  shouldTakeFocus,
  focusKey,
  testID,
}: RecapHeadingProps) {
  const styles = useThemeStyles();
  const headingRef = useRef<RNText>(null);

  useEffect(() => {
    if (!shouldTakeFocus) {
      return undefined;
    }
    let timer: ReturnType<typeof setTimeout>;
    const takeFocus = (triesLeft: number) => {
      const heading = headingRef.current;
      if (!heading) {
        return;
      }
      if (getPlatform() !== CONST.PLATFORM.WEB) {
        AccessibilityInfo.sendAccessibilityEvent(heading, 'focus');
        return;
      }
      heading.focus();
      const hasFocus = Object.is(DomUtils.getActiveElement(), heading);
      if (hasFocus || triesLeft === 0) {
        return;
      }
      timer = setTimeout(() => takeFocus(triesLeft - 1), FOCUS_RETRY_MS);
    };
    timer = setTimeout(() => takeFocus(MAX_FOCUS_TRIES - 1), FOCUS_DELAY_MS);
    return () => clearTimeout(timer);
    // A text that changes later isn't a new step.
  }, [shouldTakeFocus, focusKey]);

  return (
    <Text
      ref={headingRef}
      accessibilityRole="header"
      accessibilityLabel={accessibilityLabel}
      // The web can focus it from here, but Tab doesn't stop at it, and it gets
      // neither the app's focus ring nor the browser's.
      tabIndex={-1}
      dataSet={{programmaticFocus: true}}
      style={[styles.headingWithoutRing, style]}
      testID={testID}>
      {children}
    </Text>
  );
}

RecapHeading.displayName = 'RecapHeading';

export default RecapHeading;
