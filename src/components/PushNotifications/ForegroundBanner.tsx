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

type ForegroundBannerProps = {
  title?: string;
  body?: string;
  onPress: () => void;

  /** Its time is up */
  onHide: () => void;
  testID?: string;
};

/**
 * A notice over whatever screen is open: a title, a line, and a tap that opens
 * what it's about. It hides itself after a few seconds. Give it a `key` that
 * changes with the notice, so that a newer one gets its full time.
 */
function ForegroundBanner({
  title,
  body,
  onPress,
  onHide,
  testID,
}: ForegroundBannerProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const insets = useSafeAreaInsets();

  // The timer runs once per banner, whatever the parent renders meanwhile.
  const onHideRef = useRef(onHide);
  useEffect(() => {
    onHideRef.current = onHide;
  });
  useEffect(() => {
    const timer = setTimeout(() => onHideRef.current(), BANNER_DURATION_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Animated.View
      entering={FadeInUp}
      exiting={FadeOutUp}
      pointerEvents="box-none"
      style={[
        styles.foregroundBannerContainer,
        StyleUtils.getSafeAreaPadding(insets),
      ]}>
      <PressableWithFeedback
        onPress={onPress}
        role={CONST.ROLE.BUTTON}
        accessibilityLabel={[title, body].filter(Boolean).join('. ')}
        testID={testID}
        wrapperStyle={styles.foregroundBannerWrapper}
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
