import React, {useState, useSyncExternalStore} from 'react';
import {Keyboard, Platform, View} from 'react-native';
import type {LayoutChangeEvent} from 'react-native';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import type {KeyboardAvoidingViewProps} from './types';

/**
 * Android 15. From here on the system draws the app under its own bars, because
 * the app targets API 36 and doesn't opt out, and `adjustResize` no longer makes
 * room for the keyboard. On every version below, the window itself still gets
 * smaller, and nothing may move a second time. The settings this rests on are
 * checked in KeyboardAvoidingViewAndroid.test.tsx.
 */
const FIRST_EDGE_TO_EDGE_API_LEVEL = 35;

function subscribeToKeyboard(onChange: () => void) {
  const subscriptions = [
    Keyboard.addListener('keyboardDidShow', onChange),
    Keyboard.addListener('keyboardDidHide', onChange),
  ];
  return () => subscriptions.forEach(subscription => subscription.remove());
}

/** Where the keyboard is, or undefined while it's closed. */
const getKeyboard = () => Keyboard.metrics();

/**
 * Pads its bottom by as much as the keyboard covers.
 *
 * React Native's own component isn't used because in 0.81 it leaves a gap on
 * Android after the keyboard closes: it measures against the event for closing,
 * whose position leaves out the system's bars.
 */
function EdgeToEdgeKeyboardAvoidingView({
  enabled = true,
  keyboardVerticalOffset = 0,
  onLayout,
  style,
  ...rest
}: KeyboardAvoidingViewProps) {
  const StyleUtils = useStyleUtils();
  const {bottom: bottomInset} = useSafeAreaInsets();
  const keyboard = useSyncExternalStore(subscribeToKeyboard, getKeyboard);
  const [bottomEdge, setBottomEdge] = useState(0);

  const measure = (event: LayoutChangeEvent) => {
    const {y, height} = event.nativeEvent.layout;
    setBottomEdge(y + height);
    onLayout?.(event);
  };

  // Measured from the view's own bottom, so whatever is already below it (the
  // tab bar, the space for the system's bar) isn't added again. And never more
  // than the keyboard's height: a floating keyboard covers nothing, and turning
  // a tablet leaves the old position behind. `height` is without the system's bar.
  const covered = keyboard
    ? Math.min(
        bottomEdge + keyboardVerticalOffset - keyboard.screenY,
        keyboard.height + bottomInset,
      )
    : 0;

  return (
    <View
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...rest}
      onLayout={measure}
      style={[
        style,
        enabled && covered > 0 && StyleUtils.getPaddingBottom(covered),
      ]}
    />
  );
}

/**
 * Keeps what is inside above the keyboard. `behavior` makes no difference here:
 * the app only uses 'padding'.
 */
function KeyboardAvoidingView({
  behavior,
  contentContainerStyle,
  enabled,
  keyboardVerticalOffset,
  ...rest
}: KeyboardAvoidingViewProps) {
  if (Number(Platform.Version) < FIRST_EDGE_TO_EDGE_API_LEVEL) {
    // eslint-disable-next-line react/jsx-props-no-spreading
    return <View {...rest} />;
  }

  return (
    <EdgeToEdgeKeyboardAvoidingView
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...rest}
      enabled={enabled}
      keyboardVerticalOffset={keyboardVerticalOffset}
    />
  );
}

KeyboardAvoidingView.displayName = 'KeyboardAvoidingView';

export default KeyboardAvoidingView;
