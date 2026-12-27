import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import getJoinedStateText from './getJoinedStateText';
import type {JoinedState} from './getJoinedStateText';

/** Where somebody stands, beside their name: "Live" has its dot, as on a card. */
function JoinedStateLabel(state: JoinedState) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const text = getJoinedStateText(state, translate);

  if (text === '') {
    return null;
  }
  if (state.isLive && state.statedAsOf === undefined) {
    return (
      <View
        style={[
          styles.flexRow,
          styles.alignItemsCenter,
          styles.gap1,
          styles.flexShrink0,
        ]}>
        <View style={styles.liveDot} />
        <Text style={[styles.textLabel, styles.textStrong]}>{text}</Text>
      </View>
    );
  }
  return (
    <Text style={[styles.mutedTextLabel, styles.flexShrink0]} numberOfLines={1}>
      {text}
    </Text>
  );
}

JoinedStateLabel.displayName = 'JoinedStateLabel';

export default JoinedStateLabel;
