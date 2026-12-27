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
import {getSessionTabs} from './sessionTabPosition';

type SessionTab = ValueOf<typeof CONST.SESSION.SCREEN_TABS>;

type SessionTabsProps = {
  /** The tab on screen */
  activeTab: SessionTab;

  /** Called with the tab that was pressed */
  onTabPress: (tab: SessionTab) => void;

  /** Where the screen below is, counted in tabs from the first one (0) */
  position: SharedValue<number>;

  /** Whether there's a tab for the people the user is out with */
  isTogether?: boolean;
};

const LABELS: Record<SessionTab, TranslationPaths> = {
  [CONST.SESSION.SCREEN_TABS.ADD]: 'liveSessionScreen.tabAdd',
  [CONST.SESSION.SCREEN_TABS.DETAILS]: 'liveSessionScreen.tabDetails',
  [CONST.SESSION.SCREEN_TABS.TOGETHER]: 'liveSessionScreen.tabTogether',
};

/** Three names share the room of two, and the longest gets smaller before it's cut. */
const MIN_LABEL_SCALE = 0.7;

/**
 * The tabs under the session screen's header: one for logging drinks, one for
 * everything else about the session, and one for the people the user is out
 * with, for as long as there are any.
 *
 * They switch on a press, and on a sideways swipe over the screen below
 * (SessionTabPager), which leaves a left swipe on a drink row to the row. The
 * mark behind the tab on screen moves along with that screen.
 */
function SessionTabs({
  activeTab,
  onTabPress,
  position,
  isTogether = false,
}: SessionTabsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const tabs = getSessionTabs(isTogether);
  const tabCount = tabs.length;
  // All the tabs' width, which stays the same when one comes or goes. The mark's
  // own would only be known once it has been laid out again.
  const rowWidth = useSharedValue(0);
  const markStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX:
          Math.min(position.get(), tabCount - 1) *
          ((rowWidth.get() + variables.sessionTabsGap) / tabCount),
      },
    ],
  }));

  return (
    <View style={styles.sessionTabs}>
      <View
        style={styles.sessionTabsRow}
        role={CONST.ROLE.TABLIST}
        onLayout={event => rowWidth.set(event.nativeEvent.layout.width)}>
        <Animated.View
          style={[
            styles.sessionTabMark(tabCount),
            styles.pointerEventsNone,
            markStyle,
          ]}
          testID="session-tab-mark"
        />
        {tabs.map(tab => {
          const isActive = tab === activeTab;
          return (
            <PressableWithFeedback
              key={tab}
              accessibilityLabel={translate(LABELS[tab])}
              role={CONST.ROLE.TAB}
              aria-selected={isActive}
              onPress={() => onTabPress(tab)}
              wrapperStyle={styles.flex1}
              style={styles.sessionTab}
              testID={`session-tab-${tab}`}>
              <Text
                style={[
                  styles.sessionTabText,
                  isActive && styles.textPlainColor,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit={isTogether}
                minimumFontScale={MIN_LABEL_SCALE}>
                {translate(LABELS[tab])}
              </Text>
            </PressableWithFeedback>
          );
        })}
      </View>
    </View>
  );
}

SessionTabs.displayName = 'SessionTabs';

export default SessionTabs;
export type {SessionTab, SessionTabsProps};
