import useStyleUtils from '@hooks/useStyleUtils';
import useThemeStyles from '@hooks/useThemeStyles';
import type {StyleProp, ViewStyle} from 'react-native';
import {View} from 'react-native';

type FillerViewProps = {
  styles?: StyleProp<ViewStyle>;
  height?: number;
};

function FillerView({height, styles}: FillerViewProps) {
  const fillerHeight = height ?? 200;
  const themeStyles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  return (
    <View
      style={[themeStyles.appBG, StyleUtils.getHeight(fillerHeight), styles]}
    />
  );
}

export default FillerView;
