import React from 'react';
import {View} from 'react-native';
import useThemeStyles from '@hooks/useThemeStyles';
import type {ChartTone} from './chart/tones';

type SwatchProps = {
  tone: ChartTone;
};

/** The colour a row or a caption talks about, drawn as the bars draw it. */
function Swatch({tone}: SwatchProps) {
  const styles = useThemeStyles();

  return <View style={styles.statsSwatch(tone.fill, tone.edge)} />;
}

Swatch.displayName = 'Swatch';

export default Swatch;
