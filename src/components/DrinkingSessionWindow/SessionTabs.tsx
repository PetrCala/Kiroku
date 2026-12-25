import React from 'react';
import {View} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import type {SharedValue} from 'react-native-reanimated';
import type {ValueOf} from 'type-fest';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';

type SessionTab = ValueOf<typeof CONST.SESSION.SCREEN_TABS>;

type SessionTabsProps = {
  /** The tab on screen */
  activeTab: SessionTab;

  /** Called with the tab that was pressed */
  onTabPress: (tab: SessionTab) => void;

  /** How far the screen below is from the first tab (0) to the second (1) */
  position: SharedValue<number>;
};

const TABS: Array<{key: SessionTab; translationKey: TranslationPaths}> = [
  {
    key: CONST.SESSION.SCREEN_TABS.ADD,
    translationKey: 'liveSessionScreen.tabAdd',
  },
  {
    key: CONST.SESSION.SCREEN_TABS.DETAILS,
    translationKey: 'liveSessionScreen.tabDetails',
  },
];

/**
 * The tabs under the session screen's header: one for logging drinks, one for
 * everything else about the session.
 *
 * They switch on a press, and on a sideways swipe over the screen below
 * (SessionTabPager), which leaves a left swipe on a drink row to the row. The
 * mark behind the tab on screen moves along with that screen.
 */
function SessionTabs({activeTab, onTabPress, position}: SessionTabsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const markWidth = useSharedValue(0);
  const markStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX:
          position.get() * (markWidth.get() + variables.sessionTabsGap),
      },
    ],
  }));

  return (
    <View style={styles.sessionTabs} role={CONST.ROLE.TABLIST}>
      <Animated.View
        style={[styles.sessionTabMark, styles.pointerEventsNone, markStyle]}
        onLayout={event => markWidth.set(event.nativeEvent.layout.width)}
      />
      {TABS.map(tab => {
        const isActive = tab.key === activeTab;
        return (
          <PressableWithFeedback
            key={tab.key}
            accessibilityLabel={translate(tab.translationKey)}
            role={CONST.ROLE.TAB}
            aria-selected={isActive}
            onPress={() => onTabPress(tab.key)}
            wrapperStyle={styles.flex1}
            style={styles.sessionTab}
            testID={`session-tab-${tab.key}`}>
            <Text
              style={[styles.sessionTabText, isActive && styles.textPlainColor]}
              numberOfLines={1}>
              {translate(tab.translationKey)}
            </Text>
          </PressableWithFeedback>
        );
      })}
    </View>
  );
}

SessionTabs.displayName = 'SessionTabs';

export default SessionTabs;
export type {SessionTab, SessionTabsProps};
