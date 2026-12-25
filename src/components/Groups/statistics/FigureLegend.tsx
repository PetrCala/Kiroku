import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import type {LegendText} from './words';

type FigureLegendProps = {
  legend: LegendText;
};

/**
 * What the thick bar and the thin one stand for. It isn't there for a screen
 * reader: the bars aren't read, and each row says when its figures are from.
 */
function FigureLegend({legend: {now, before}}: FigureLegendProps) {
  const styles = useThemeStyles();

  return (
    <View
      style={styles.groupFigureLegend}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      testID="group-statistics-legend">
      <View style={styles.groupFigureLegendItem}>
        <View style={[styles.groupFigureLegendBar, styles.groupFigureBarNow]} />
        <Text style={styles.statsNote}>{now}</Text>
      </View>
      {!!before && (
        <View style={styles.groupFigureLegendItem}>
          <View
            style={[styles.groupFigureLegendBar, styles.groupFigureBarBefore]}
          />
          <Text style={styles.statsNote}>{before}</Text>
        </View>
      )}
    </View>
  );
}

FigureLegend.displayName = 'FigureLegend';

export default FigureLegend;
