import React from 'react';
import useFeatureFlag from '@hooks/useFeatureFlag';
import type ReactComponentModule from '@src/types/utils/ReactComponentModule';

/**
 * The Statistics tab. Each of the two screens is only loaded once it's the one
 * to show: the old one pulls in Skia and Victory, which the new one replaces.
 */
function StatisticsScreen() {
  const isNewStatistics = useFeatureFlag('NEW_STATISTICS');

  if (isNewStatistics) {
    const PeriodStatisticsScreen =
      require<ReactComponentModule>('./period/PeriodStatisticsScreen').default;
    return <PeriodStatisticsScreen />;
  }

  const LegacyStatisticsScreen =
    require<ReactComponentModule>('./LegacyStatisticsScreen').default;
  return <LegacyStatisticsScreen />;
}

StatisticsScreen.displayName = 'StatisticsScreen';

export default StatisticsScreen;
