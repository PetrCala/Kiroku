import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';

type SpokenRowProps = {
  /** All of the row in sentences */
  spoken: string;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
  testID: string;
};

/**
 * A row that opens nothing, and for a screen reader still one element with one
 * text. What's in it is hidden there: on the web it would be read as well.
 */
function SpokenRow({spoken, style, children, testID}: SpokenRowProps) {
  return (
    <View accessible role="group" accessibilityLabel={spoken} testID={testID}>
      <View
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={style}>
        {children}
      </View>
    </View>
  );
}

SpokenRow.displayName = 'SpokenRow';

export default SpokenRow;
