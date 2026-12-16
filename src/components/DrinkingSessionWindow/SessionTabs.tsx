import React from 'react';
import {View} from 'react-native';
import type {ValueOf} from 'type-fest';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';

type SessionTab = ValueOf<typeof CONST.SESSION.SCREEN_TABS>;

type SessionTabsProps = {
  /** The tab on screen */
  activeTab: SessionTab;

  /** Called with the tab that was pressed */
  onTabPress: (tab: SessionTab) => void;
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
 * (SessionTabSwipeArea), which leaves a left swipe on a drink row to the row.
 */
function SessionTabs({activeTab, onTabPress}: SessionTabsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <View style={styles.sessionTabs} role={CONST.ROLE.TABLIST}>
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
            style={[styles.sessionTab, isActive && styles.sessionTabActive]}
            testID={`session-tab-${tab.key}`}>
            <Text
              style={[
                styles.sessionTabText,
                isActive && styles.sessionTabTextActive,
              ]}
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
