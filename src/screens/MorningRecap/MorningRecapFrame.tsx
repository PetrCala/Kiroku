import React, {useEffect} from 'react';
import type {ReactNode} from 'react';
import {StyleSheet, View} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import FocusTrapForScreen from '@components/FocusTrap/FocusTrapForScreen';
import RecapBackdrop from '@components/MorningRecap/RecapBackdrop';
import type {RecapBackdropProps} from '@components/MorningRecap/RecapBackdrop';
import type {RecapSize} from '@components/MorningRecap/types';
import useIsInPhoneFrame from '@hooks/useIsInPhoneFrame';
import useKeyboardShortcut from '@hooks/useKeyboardShortcut';
import useOnboardingLayout from '@hooks/useOnboardingLayout';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import Overlay from '@libs/Navigation/AppNavigator/Navigators/Overlay';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {RecapExit} from './useRecapExit';

const FADE_IN_MS = 220;
const FADE_OUT_MS = 260;
const FADE_OUT_REDUCED_MS = 160;

// Each step moves the focus to its heading (`RecapHeading`). Left to itself, the
// trap would first put it on the cross, with a ring around it. And Escape would
// switch it off, also where the recap stays: while it's saving, for example.
const FOCUS_TRAP_SETTINGS = {
  focusTrapOptions: {initialFocus: false, escapeDeactivates: false},
} as const;

// It comes in evenly, as the first thing of the opening, which runs evenly
// too. It leaves on CSS's ease-out.
const FADE_IN_EASING = Easing.linear;
const FADE_OUT_EASING = Easing.bezier(0, 0, 0.58, 1);

type MorningRecapFrameProps = {
  /** From `useRecapExit`. Once it's set the recap fades out, and then it runs. */
  exit: RecapExit | undefined;

  /** Escape on a keyboard. The same as the cross. */
  onEscape: () => void;

  /** What a screen reader calls it: the session's name, or that it's the recap */
  label: string;

  /** The sky behind the recap, for the opening */
  dawn?: RecapBackdropProps['dawn'];

  /**
   * Gets the room there is inside the safe areas, known before anything is
   * drawn. In a low window it's more than that, and the recap scrolls.
   */
  children: (size: RecapSize) => ReactNode;

  testID: string;
};

/**
 * What the morning recap stands in: the whole screen on a phone, a card over
 * the dimmed app in a wide window, like the onboarding. The navigator doesn't
 * animate it (`morningRecap` in `getRootNavigatorScreenOptions`), so it fades in
 * and out here, together with the overlay.
 *
 * Android's back button is the recap's own (`MorningRecap`): what it does
 * depends on the step the user is on.
 */
function MorningRecapFrame({
  exit,
  onEscape,
  label,
  dawn,
  children,
  testID,
}: MorningRecapFrameProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const insets = useSafeAreaInsets();
  const {windowWidth, windowHeight} = useWindowDimensions();
  const {isMediumOrLargerScreenWidth} = useOnboardingLayout();
  // On the web's desktop layout the app is as wide as a phone, but the recap's
  // card covers the whole browser window.
  const isInPhoneFrame = useIsInPhoneFrame();
  const isCard = isMediumOrLargerScreenWidth || isInPhoneFrame;
  const isReducedMotion = useReducedMotion();

  const opacity = useSharedValue(0);
  const fadeStyle = useAnimatedStyle(() => ({opacity: opacity.get()}));
  const fadeOutTime = isReducedMotion ? FADE_OUT_REDUCED_MS : FADE_OUT_MS;
  const isLeaving = !!exit;
  useEffect(() => {
    opacity.set(
      withTiming(isLeaving ? 0 : 1, {
        duration: isLeaving ? fadeOutTime : FADE_IN_MS,
        easing: isLeaving ? FADE_OUT_EASING : FADE_IN_EASING,
        // A fade isn't a movement. Without it the recap would cut in and out.
        reduceMotion: ReduceMotion.Never,
      }),
    );
  }, [isLeaving, fadeOutTime, opacity]);

  useEffect(() => {
    if (!exit) {
      return undefined;
    }
    const timer = setTimeout(exit.then, fadeOutTime);
    return () => clearTimeout(timer);
  }, [exit, fadeOutTime]);

  useKeyboardShortcut(CONST.KEYBOARD_SHORTCUTS.ESCAPE, () => onEscape(), {
    shouldBubble: true,
  });

  const room: RecapSize = isCard
    ? {
        width: variables.onboardingModalWidth,
        height: Math.min(variables.onboardingModalHeight, windowHeight),
      }
    : {
        width: windowWidth - insets.left - insets.right,
        height: windowHeight - insets.top - insets.bottom,
      };
  const size: RecapSize = {
    ...room,
    height: Math.max(variables.recapMinHeight, room.height),
  };

  return (
    <Animated.View
      style={[
        StyleSheet.absoluteFill,
        isLeaving && styles.pointerEventsNone,
        fadeStyle,
      ]}
      testID={testID}>
      {/* A click beside the card does nothing. Leaving counts as having seen
          the recap, so it takes the cross or Escape. */}
      {!!isCard && <Overlay />}
      <View style={styles.onboardingNavigatorOuterView}>
        <FocusTrapForScreen focusTrapSettings={FOCUS_TRAP_SETTINGS}>
          <View
            role="dialog"
            aria-modal
            aria-label={label}
            accessibilityViewIsModal
            style={[styles.OnboardingNavigatorInnerView(isCard), styles.appBG]}>
            <RecapBackdrop dawn={dawn} />
            <View
              style={[
                styles.flex1,
                !isCard && StyleUtils.getSafeAreaPadding(insets, 1),
              ]}>
              {children(size)}
            </View>
          </View>
        </FocusTrapForScreen>
      </View>
    </Animated.View>
  );
}

MorningRecapFrame.displayName = 'MorningRecapFrame';

export default MorningRecapFrame;
export type {MorningRecapFrameProps};
