import React from 'react';
import {StyleSheet, View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

/** Larger than the circle: the drawing has room around it in its own file. */
const LOGO_SIZE = 60;

const localStyles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});

/** Kiroku's own photo, for a row that comes from the app and not a person. */
function KirokuPhoto() {
  const theme = useTheme();
  const styles = useThemeStyles();
  // White on white needs an edge. On the dark background it has one.
  const hasEdge = theme.colorScheme === CONST.COLOR_SCHEME.LIGHT;
  return (
    <View
      style={[
        styles.avatarMedium,
        localStyles.circle,
        {backgroundColor: theme.white},
        hasEdge && {borderWidth: 1, borderColor: theme.border},
      ]}>
      <Icon src={KirokuIcons.Logo} width={LOGO_SIZE} height={LOGO_SIZE} />
    </View>
  );
}

KirokuPhoto.displayName = 'KirokuPhoto';

export default KirokuPhoto;
