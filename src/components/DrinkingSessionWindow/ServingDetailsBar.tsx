import React, {useEffect, useRef} from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';

const TOGGLE_MS = 180;

type ServingDetailsBarProps = {
  /** The serving the add button logs, e.g. "500 ml, 5%" */
  serving: string;

  /** Whether the steppers show under the bar */
  isExpanded: boolean;

  /** Called when the bar is pressed, to open or close it */
  onToggle: () => void;

  /** The size and strength steppers */
  children: ReactNode;
};

/**
 * The bar right above the add button that the size and strength steppers are
 * behind. Closed, it says the serving a tap on Add logs, with an arrow up for
 * more. Open, it is the top of a card that holds the steppers, and the arrow
 * points down. The steppers show the serving then, so the bar doesn't repeat it.
 */
function ServingDetailsBar({
  serving,
  isExpanded,
  onToggle,
  children,
}: ServingDetailsBarProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  // Only a press here moves it. The state the user left it in is read from
  // storage as the screen opens, and is there at once.
  const isPressedRef = useRef(false);
  const openness = useSharedValue(isExpanded ? 1 : 0);
  useEffect(() => {
    const target = isExpanded ? 1 : 0;
    openness.set(
      isPressedRef.current
        ? withTiming(target, {
            duration: TOGGLE_MS,
            easing: Easing.out(Easing.quad),
          })
        : target,
    );
    isPressedRef.current = false;
  }, [isExpanded, openness]);

  const steppersStyle = useAnimatedStyle(() => ({
    height: openness.get() * variables.servingStepperHeight,
    marginTop: -openness.get() * variables.servingDetailsBarOverlap,
    opacity: openness.get(),
  }));

  return (
    <View style={styles.servingDetails} testID="serving-details">
      <PressableWithFeedback
        accessibilityLabel={translate('liveSessionScreen.servingDetails', {
          serving,
        })}
        accessibilityRole={CONST.ROLE.BUTTON}
        accessibilityState={{expanded: isExpanded}}
        aria-expanded={isExpanded}
        onPress={() => {
          isPressedRef.current = true;
          onToggle();
        }}
        wrapperStyle={styles.servingDetailsBarWrapper}
        style={[
          styles.servingDetailsBar,
          isExpanded && styles.servingDetailsBarOpen,
        ]}
        testID="serving-details-bar">
        {!isExpanded && (
          <Text
            style={styles.servingDetailsBarText}
            numberOfLines={1}
            testID="serving-details-serving">
            {serving}
          </Text>
        )}
        <Icon
          src={isExpanded ? KirokuIcons.ArrowDown : KirokuIcons.ArrowUp}
          width={variables.iconSizeSmall}
          height={variables.iconSizeSmall}
          fill={theme.icon}
        />
      </PressableWithFeedback>
      <Animated.View style={[styles.overflowHidden, steppersStyle]}>
        {!!isExpanded && <View style={styles.servingSteppers}>{children}</View>}
      </Animated.View>
    </View>
  );
}

ServingDetailsBar.displayName = 'ServingDetailsBar';

export default ServingDetailsBar;
export type {ServingDetailsBarProps};
