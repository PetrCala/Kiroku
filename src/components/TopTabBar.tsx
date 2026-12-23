import React from 'react';
import {TabBar} from 'react-native-tab-view';
import type {
  NavigationState,
  SceneRendererProps,
  TabDescriptor,
} from 'react-native-tab-view';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useStyleUtils from '@hooks/useStyleUtils';
import Text from './Text';

/** Minimal route shape shared by every top-tab screen. */
type TopTabRoute = {
  key: string;
  title: string;
};

type TopTabBarRenderProps<T extends TopTabRoute = TopTabRoute> =
  SceneRendererProps & {
    navigationState: NavigationState<T>;
    options: Record<string, TabDescriptor<T>> | undefined;
  };

type TopTabBarProps<T extends TopTabRoute = TopTabRoute> = {
  /** The props `react-native-tab-view` passes to `renderTabBar`. */
  tabBarProps: TopTabBarRenderProps<T>;
};

type TopTabLabelProps = {
  title: TopTabRoute['title'];
  color: string;
};

function TopTabLabel({title, color}: TopTabLabelProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  // Tabs are fixed equal-width (`scrollEnabled={false}`), so a long label like
  // "Breakdown" can overflow a narrow tab. Keep it on one line and let it shrink
  // to fit rather than wrap or truncate, so every label stays readable at any
  // screen width.
  return (
    <Text
      style={[styles.topTabBarLabel, StyleUtils.getTextColorStyle(color)]}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.8}>
      {title}
    </Text>
  );
}

TopTabLabel.displayName = 'TopTabLabel';

function renderTopTabLabel({
  route,
  color,
}: {
  route: TopTabRoute;
  color: string;
}): React.ReactNode {
  return <TopTabLabel title={route.title} color={color} />;
}

/** Shared `commonOptions` for a top-tab `TabView` — themes the labels. */
const TOP_TAB_COMMON_OPTIONS: TabDescriptor<TopTabRoute> = {
  label: renderTopTabLabel,
};

/**
 * The themed top tab bar shared by the Statistics and Social screens so their
 * inner tabs look identical. Pass it to a `react-native-tab-view` `TabView` via
 * `renderTabBar={tabBarProps => <TopTabBar tabBarProps={tabBarProps} />}` and
 * pass `TOP_TAB_COMMON_OPTIONS` to the `TabView`'s `commonOptions`.
 */
function TopTabBar<T extends TopTabRoute>({tabBarProps}: TopTabBarProps<T>) {
  const styles = useThemeStyles();
  const theme = useTheme();
  return (
    <TabBar
      layout={tabBarProps.layout}
      position={tabBarProps.position}
      jumpTo={tabBarProps.jumpTo}
      navigationState={tabBarProps.navigationState}
      options={tabBarProps.options}
      scrollEnabled={false}
      style={styles.topTabBar}
      indicatorStyle={styles.topTabBarIndicator}
      activeColor={theme.text}
      inactiveColor={theme.textSupporting}
      pressColor={theme.hoverComponentBG}
    />
  );
}

TopTabBar.displayName = 'TopTabBar';

export default TopTabBar;
export {TOP_TAB_COMMON_OPTIONS};
export type {TopTabRoute, TopTabBarRenderProps};
