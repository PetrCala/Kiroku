import React from 'react';
import Button from '@components/Button';
import StatCard from '@components/Statistics/period/StatCard';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import useStartSession from './useStartSession';

/** All there is before the first session: what will be here, and the way to it. */
function NeverLogged() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const startSession = useStartSession();

  return (
    <StatCard testID="statistics-never-logged">
      <Text style={[styles.statsText, styles.mb3]}>
        {translate('periodStatistics.neverLogged.message')}
      </Text>
      <Button
        success
        large
        text={translate('periodStatistics.neverLogged.button')}
        onPress={() => {
          startSession();
        }}
        testID="statistics-start-session"
      />
    </StatCard>
  );
}

NeverLogged.displayName = 'NeverLogged';

export default NeverLogged;
