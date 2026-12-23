import {useIsFocused} from '@react-navigation/native';
import React, {useEffect, useState} from 'react';
import type {ComponentType} from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import OfflineIndicator from '@components/OfflineIndicator';
import ScreenWrapper from '@components/ScreenWrapper';
import useBottomTabBarHeight from '@hooks/useBottomTabBarHeight';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useStyleUtils from '@hooks/useStyleUtils';
import Log from '@libs/Log';
import importOrReloadPage from './importOrReloadPage';
import type {ImportOptions} from './importOrReloadPage/types';
import NotLoaded from './NotLoaded';
import PeriodStatisticsSkeleton from './PeriodStatisticsSkeleton';
import usePeriodKind from './usePeriodKind';

// Outside the component, because the React Compiler can't read an `import()`.
const loadContent = (options: ImportOptions) =>
  importOrReloadPage(() => import('./PeriodStatistics'), options);

/**
 * The Statistics tab behind `NEW_STATISTICS` (docs/statistics.md): one period
 * at a time, and every card about that period.
 *
 * This file and what it imports are in the app's main bundle, so keep it to the
 * header, the skeleton and the message for when the rest can't be had. The
 * cards, the charts and the ledger behind them are loaded once the skeleton is
 * on screen.
 */
function PeriodStatisticsScreen() {
  const {translate} = useLocalize();
  const StyleUtils = useStyleUtils();
  const bottomTabBarHeight = useBottomTabBarHeight();
  const isFocused = useIsFocused();
  const {isOffline} = useNetwork();
  const {kind, selectKind} = usePeriodKind();
  const [Content, setContent] = useState<ComponentType | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [timesAskedFor, setTimesAskedFor] = useState(0);

  // On the web this is a download. One that fails is made again on the next
  // visit, when the connection comes or goes, and when it's asked for.
  useEffect(() => {
    if (Content || !isFocused) {
      return;
    }
    const attempt = new AbortController();
    loadContent({isAskedFor: timesAskedFor > 0, signal: attempt.signal})
      .then(module => setContent(() => module.default))
      .catch((error: unknown) => {
        if (attempt.signal.aborted) {
          return;
        }
        Log.warn('[Statistics] The code of the screen could not be loaded', {
          error: String(error),
        });
        setHasFailed(true);
      });
    return () => attempt.abort();
  }, [Content, isFocused, isOffline, timesAskedFor]);

  const tryAgain = () => {
    setHasFailed(false);
    setTimesAskedFor(times => times + 1);
  };

  const renderContent = () => {
    if (Content) {
      return <Content />;
    }
    if (hasFailed) {
      return <NotLoaded isOffline={isOffline} onTryAgain={tryAgain} />;
    }
    return <PeriodStatisticsSkeleton kind={kind} onSelectKind={selectKind} />;
  };

  return (
    <ScreenWrapper
      testID="Statistics Screen"
      includeSafeAreaPaddingBottom={false}
      shouldShowOfflineIndicator={false}>
      <HeaderWithBackButton
        title={translate('statistics.title')}
        shouldShowBackButton={false}
      />
      {renderContent()}
      <OfflineIndicator
        style={StyleUtils.getMarginBottom(bottomTabBarHeight)}
      />
    </ScreenWrapper>
  );
}

PeriodStatisticsScreen.displayName = 'PeriodStatisticsScreen';

export default PeriodStatisticsScreen;
