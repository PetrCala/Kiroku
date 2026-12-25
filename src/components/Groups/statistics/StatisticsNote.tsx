import React from 'react';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';

/** What isn't counted, and in whose units the rest is where there are any. */
function StatisticsNote({hasUnits}: {hasUnits: boolean}) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <Text
      style={[styles.statsNote, styles.statsAfterword]}
      testID="group-statistics-note">
      {hasUnits
        ? `${translate('groups.statistics.note')} ${translate('groups.statistics.noteUnits')}`
        : translate('groups.statistics.note')}
    </Text>
  );
}

StatisticsNote.displayName = 'StatisticsNote';

export default StatisticsNote;
