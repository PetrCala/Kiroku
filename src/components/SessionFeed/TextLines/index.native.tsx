import React from 'react';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import type {TextLinesProps} from './types';

/**
 * Lays a text out unseen, over the whole width of what it's in, and says where
 * its lines break.
 */
function TextLines({children, style, onLines}: TextLinesProps) {
  const styles = useThemeStyles();

  return (
    <Text
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[style, styles.measuredText]}
      onTextLayout={({nativeEvent}) =>
        onLines(nativeEvent.lines.map(({text, width}) => ({text, width})))
      }>
      {children}
    </Text>
  );
}

TextLines.displayName = 'TextLines';

export default TextLines;
