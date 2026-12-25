import React from 'react';
import {View} from 'react-native';
import useHomePlace from '@hooks/useHomePlace';
import useThemeStyles from '@hooks/useThemeStyles';
import * as HomeLook from '@libs/Plus/homeLook';

type HomeTouchAreaProps = {
  /** Home, all of it */
  children: React.ReactNode;
};

const noticeTouch = () => {
  HomeLook.touchHome();
  // Only noticed. Whatever was touched still gets it.
  return false;
};

/**
 * Hears of every touch on Home before anything on it does. Somebody who has
 * begun to do something there gets no page of ours over it (`useNudge`). It also
 * says when Home comes to the front, for all of the ads at once.
 */
function HomeTouchArea({children}: HomeTouchAreaProps) {
  const styles = useThemeStyles();
  useHomePlace();
  return (
    <View style={styles.flex1} onStartShouldSetResponderCapture={noticeTouch}>
      {children}
    </View>
  );
}

HomeTouchArea.displayName = 'HomeTouchArea';

export default HomeTouchArea;
