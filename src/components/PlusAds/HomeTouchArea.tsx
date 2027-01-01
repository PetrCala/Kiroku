import React from 'react';
import TouchArea from '@components/TouchArea';
import useHomePlace from '@hooks/useHomePlace';
import useThemeStyles from '@hooks/useThemeStyles';
import * as HomeLook from '@libs/Plus/homeLook';

type HomeTouchAreaProps = {
  /** Home, all of it */
  children: React.ReactNode;
};

const noticeTouch = () => HomeLook.touchHome();

/**
 * Hears of every touch on Home before anything on it does, and of everything a
 * screen reader presses there. Somebody who has begun to do something gets no
 * page of ours over it (`useNudge`). It also says when Home comes to the front,
 * for all of the ads at once.
 */
function HomeTouchArea({children}: HomeTouchAreaProps) {
  const styles = useThemeStyles();
  useHomePlace();
  return (
    <TouchArea style={styles.flex1} onTouch={noticeTouch}>
      {children}
    </TouchArea>
  );
}

HomeTouchArea.displayName = 'HomeTouchArea';

export default HomeTouchArea;
