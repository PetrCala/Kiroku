import React from 'react';
import {View} from 'react-native';
import useThemeStyles from '@hooks/useThemeStyles';
import * as PlusActions from '@userActions/Plus';

type HomeTouchAreaProps = {
  /** Home, all of it */
  children: React.ReactNode;
};

const noticeTouch = () => {
  PlusActions.touchHome();
  // Only noticed. Whatever was touched still gets it.
  return false;
};

/**
 * Hears of every touch on Home before anything on it does. Somebody who has
 * begun to do something there gets no page of ours over it (`useNudge`).
 */
function HomeTouchArea({children}: HomeTouchAreaProps) {
  const styles = useThemeStyles();
  return (
    <View style={styles.flex1} onStartShouldSetResponderCapture={noticeTouch}>
      {children}
    </View>
  );
}

HomeTouchArea.displayName = 'HomeTouchArea';

export default HomeTouchArea;
