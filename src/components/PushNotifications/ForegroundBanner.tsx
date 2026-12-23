import React, {useEffect, useRef} from 'react';
import {View} from 'react-native';
import Animated, {FadeInUp, FadeOutUp} from 'react-native-reanimated';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

/** How long a foreground banner stays up before hiding itself. */
const BANNER_DURATION_MS = 5000;

/** Gap between the banner and the top safe-area edge. */
const BANNER_TOP_OFFSET = 8;

type ForegroundBannerProps = {
  title?: string;
  body?: string;
  onPress: () => void;

  /** Its time is up */
  onHide: () => void;

  /** What the banner is about. Something new gets the full time again. */
  shownFor: unknown;
  testID?: string;
};

/**
 * A notice over whatever screen is open: a title, a line, and a tap that opens
 * what it's about. It hides itself after a few seconds.
 */
function ForegroundBanner({
  title,
  body,
  onPress,
  onHide,
  shownFor,
  testID,
}: ForegroundBannerProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const insets = useSafeAreaInsets();

  // The timer runs once per notice, whatever the parent renders meanwhile.
  const onHideRef = useRef(onHide);
  useEffect(() => {
    onHideRef.current = onHide;
  });
  useEffect(() => {
    const timer = setTimeout(() => onHideRef.current(), BANNER_DURATION_MS);
    return () => clearTimeout(timer);
  }, [shownFor]);

  return (
    <Animated.View
      entering={FadeInUp}
      exiting={FadeOutUp}
      pointerEvents="box-none"
      style={[
        styles.pushNotificationBannerContainer,
        StyleUtils.getTop(insets.top + BANNER_TOP_OFFSET),
      ]}>
      <PressableWithFeedback
        onPress={onPress}
        role={CONST.ROLE.BUTTON}
        accessibilityLabel={[title, body].filter(Boolean).join('. ')}
        testID={testID}
        style={styles.pushNotificationBanner}>
        <View>
          {!!title && (
            <Text style={[styles.textNormal, styles.textStrong]}>{title}</Text>
          )}
          {!!body && (
            <Text style={[styles.textNormal, styles.mt1]} numberOfLines={3}>
              {body}
            </Text>
          )}
        </View>
      </PressableWithFeedback>
    </Animated.View>
  );
}

ForegroundBanner.displayName = 'ForegroundBanner';

export default ForegroundBanner;
