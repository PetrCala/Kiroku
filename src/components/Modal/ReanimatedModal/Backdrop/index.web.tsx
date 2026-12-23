import React from 'react';
import type {ViewStyle} from 'react-native';
import {View} from 'react-native';
import type {CSSStyle} from 'react-native-reanimated';
import Animated, {
  cubicBezier,
  Keyframe,
  ReduceMotion,
} from 'react-native-reanimated';
import type {BackdropProps} from '@components/Modal/ReanimatedModal/types';
import {
  EASING_CONTROL_POINTS,
  getModalOutAnimation,
} from '@components/Modal/ReanimatedModal/utils';
import {PressableWithoutFeedback} from '@components/Pressable';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';

const cssEasing = cubicBezier(...EASING_CONTROL_POINTS);

function Backdrop({
  style,
  customBackdrop,
  onBackdropPress,
  animationInTiming = CONST.MODAL.ANIMATION_TIMING.DEFAULT_IN,
  animationOutTiming = CONST.MODAL.ANIMATION_TIMING.DEFAULT_OUT,
  isBackdropVisible,
  backdropOpacity = variables.overlayOpacity,
}: BackdropProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  const Exiting = backdropOpacity
    ? new Keyframe(getModalOutAnimation('fadeOut', backdropOpacity))
        .duration(animationOutTiming)
        .reduceMotion(ReduceMotion.Never)
    : undefined;

  // The dim is this view's own opacity, so both fades have to meet at
  // `backdropOpacity`. The reveal is a CSS animation, not an `entering`
  // keyframe: on web Reanimated hides an entering view until its keyframe
  // starts, holds the keyframe's last frame, and deletes the keyframe on a
  // timer, which can leave the backdrop hidden for good in a background tab.
  const backdropStyle: CSSStyle<ViewStyle> = {
    opacity: backdropOpacity,
    animationName: {from: {opacity: 0}, to: {opacity: backdropOpacity}},
    animationDuration: animationInTiming,
    animationTimingFunction: cssEasing,
  };

  if (!customBackdrop) {
    return (
      <PressableWithoutFeedback
        accessible
        accessibilityLabel={translate('modal.backdropLabel')}
        onPress={onBackdropPress}
        style={[styles.userSelectNone, styles.cursorAuto]}
        dataSet={{[CONST.SELECTION_SCRAPER_HIDDEN_ELEMENT]: true}}>
        {isBackdropVisible && (
          <Animated.View
            style={[styles.modalBackdrop, backdropStyle, style]}
            exiting={Exiting}
          />
        )}
      </PressableWithoutFeedback>
    );
  }
  return (
    isBackdropVisible && (
      <View
        style={[styles.userSelectNone]}
        dataSet={{[CONST.SELECTION_SCRAPER_HIDDEN_ELEMENT]: true}}>
        <Animated.View
          exiting={Exiting}
          style={[styles.modalBackdrop, backdropStyle, style]}>
          {!!customBackdrop && customBackdrop}
        </Animated.View>
      </View>
    )
  );
}

export default Backdrop;
