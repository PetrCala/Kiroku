import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

/** Larger than the circle: the drawing has room around it in its own file. */
const LOGO_SIZE = 60;

/** Kiroku's own photo, for a row that comes from the app and not a person. */
function KirokuPhoto() {
  const theme = useTheme();
  const styles = useThemeStyles();
  // On the dark background it stands out by itself.
  const hasEdge = theme.colorScheme === CONST.COLOR_SCHEME.LIGHT;
  return (
    <View
      style={[
        styles.avatarMedium,
        styles.kirokuPhoto,
        hasEdge && styles.kirokuPhotoEdge,
      ]}>
      <Icon src={KirokuIcons.Logo} width={LOGO_SIZE} height={LOGO_SIZE} />
    </View>
  );
}

KirokuPhoto.displayName = 'KirokuPhoto';

export default KirokuPhoto;
