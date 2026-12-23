import React from 'react';
import Button from '@components/Button';
import StatCard from '@components/Statistics/period/StatCard';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';

type NotLoadedProps = {
  isOffline: boolean;
  onTryAgain: () => void;
};

/** In place of the screen when its code couldn't be loaded. */
function NotLoaded({isOffline, onTryAgain}: NotLoadedProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <StatCard testID="statistics-not-loaded">
      <Text style={[styles.statsText, styles.mb3]}>
        {translate(
          isOffline
            ? 'periodStatistics.notLoaded.offline'
            : 'periodStatistics.notLoaded.failed',
        )}
      </Text>
      <Button
        large
        text={translate('periodStatistics.notLoaded.tryAgain')}
        onPress={onTryAgain}
        testID="statistics-try-again"
      />
    </StatCard>
  );
}

NotLoaded.displayName = 'NotLoaded';

export default NotLoaded;
