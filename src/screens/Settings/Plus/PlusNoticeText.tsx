import React from 'react';
import type {StyleProp, TextStyle} from 'react-native';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {PlusNotice} from './usePlusPurchase';

type PlusNoticeTextProps = {
  notice: PlusNotice | undefined;
  style?: StyleProp<TextStyle>;
};

/** How buying or restoring went. A screen reader says it as it comes up. */
function PlusNoticeText({notice, style}: PlusNoticeTextProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  if (!notice) {
    return null;
  }
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={[
        styles.plusNotice,
        notice.isError ? styles.textDanger : styles.textPlainColor,
        style,
      ]}
      testID="plus-notice">
      {translate(notice.text)}
    </Text>
  );
}

PlusNoticeText.displayName = 'PlusNoticeText';

export default PlusNoticeText;
