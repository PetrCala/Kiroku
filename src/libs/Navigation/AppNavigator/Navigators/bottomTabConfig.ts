import type {ComponentType} from 'react';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import type {BottomTabName} from '@navigation/types';
import type {TranslationPaths} from '@src/languages/types';
import SCREENS from '@src/SCREENS';
import type IconAsset from '@src/types/utils/IconAsset';
import type ReactComponentModule from '@src/types/utils/ReactComponentModule';

/**
 * A single bottom-tab definition shared by the navigator and its custom tab bar,
 * so the two never drift on which tabs exist, their order, their labels, or
 * their icons.
 */
type BottomTabConfigItem = {
  /** Screen name registered in the bottom tab navigator. Also the tab route name. */
  name: BottomTabName;

  /** Lazily-loaded screen component for the tab root. */
  getComponent: () => ComponentType;

  /** Localized label key (en.ts is the source of truth). */
  labelKey: TranslationPaths;

  /** In-app SVG icon used by the custom tab bar (rendered via `Icon`). */
  webIcon: IconAsset;
};

const BOTTOM_TAB_CONFIG: BottomTabConfigItem[] = [
  {
    name: SCREENS.HOME,
    getComponent: () =>
      require<ReactComponentModule>('@screens/HomeScreen').default,
    labelKey: 'bottomTabBar.home',
    webIcon: KirokuIcons.Calendar,
  },
  {
    name: SCREENS.SOCIAL.ROOT,
    getComponent: () =>
      require<ReactComponentModule>('@screens/Social/SocialScreen').default,
    labelKey: 'bottomTabBar.friends',
    webIcon: KirokuIcons.Users,
  },
  {
    name: SCREENS.STATISTICS.ROOT,
    getComponent: () =>
      require<ReactComponentModule>('@screens/Statistics/StatisticsScreen')
        .default,
    labelKey: 'bottomTabBar.statistics',
    webIcon: KirokuIcons.Statistics,
  },
  {
    name: SCREENS.SETTINGS.ROOT,
    getComponent: () =>
      require<ReactComponentModule>('@screens/Settings/SettingsScreen').default,
    labelKey: 'bottomTabBar.settings',
    webIcon: KirokuIcons.Settings,
  },
];

export default BOTTOM_TAB_CONFIG;
export type {BottomTabConfigItem};
