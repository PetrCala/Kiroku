import React, {useEffect, useRef} from 'react';
import type {View} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Button from '@components/Button';
import useThemeStyles from '@hooks/useThemeStyles';
import getPlatform from '@libs/getPlatform';
import CONST from '@src/CONST';
import type {RecapPressEvent} from './useRecapWalk';

const FADE_MS = 200;

type RecapFooterButton = {
  text: string;
  onPress: (event?: RecapPressEvent) => void;

  /** The yellow one: the way on that the screen suggests */
  isSuggested?: boolean;

  /** Lower and without a background, for the second of two */
  isFlat?: boolean;

  /** It's working. It can't be pressed again meanwhile. */
  isBusy?: boolean;

  testID: string;
};

type RecapFooterProps = {
  buttons: RecapFooterButton[];

  /** While the night plays the buttons fade away, and their space stays */
  isHidden?: boolean;

  /** Whether the recap is still opening. It brings the buttons in itself. */
  isOpening?: boolean;
};

/** The way on, at the bottom of the recap. */
function RecapFooter({
  buttons,
  isHidden = false,
  isOpening = false,
}: RecapFooterProps) {
  const styles = useThemeStyles();
  const opacity = useSharedValue(isHidden ? 0 : 1);
  useEffect(() => {
    opacity.set(withTiming(isHidden ? 0 : 1, {duration: FADE_MS}));
  }, [isHidden, opacity]);
  const fadeStyle = useAnimatedStyle(() => ({opacity: opacity.get()}));

  // On the web, Tab would still stop at buttons nobody can see.
  const footerRef = useRef<View>(null);
  const isInert = isHidden || isOpening;
  useEffect(() => {
    if (getPlatform() !== CONST.PLATFORM.WEB) {
      return;
    }
    const footer = footerRef.current as unknown as HTMLElement | null;
    footer?.toggleAttribute('inert', isInert);
  }, [isInert]);

  return (
    <Animated.View
      ref={footerRef}
      aria-hidden={isHidden}
      accessibilityElementsHidden={isHidden}
      importantForAccessibility={isHidden ? 'no-hide-descendants' : 'auto'}
      style={[
        styles.recapFooter,
        isHidden && styles.pointerEventsNone,
        fadeStyle,
      ]}
      testID="recap-footer">
      {buttons.map(
        ({text, onPress, isSuggested, isFlat = false, isBusy, testID}) => (
          <Button
            key={testID}
            large={!isFlat}
            success={isSuggested}
            isLoading={isBusy}
            text={text}
            onPress={onPress}
            innerStyles={isFlat ? styles.recapFooterFlatButton : undefined}
            testID={testID}
          />
        ),
      )}
    </Animated.View>
  );
}

RecapFooter.displayName = 'RecapFooter';

export default RecapFooter;
export type {RecapFooterButton, RecapFooterProps};
