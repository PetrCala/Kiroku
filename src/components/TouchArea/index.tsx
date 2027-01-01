import React, {useCallback, useContext} from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import TouchAreaContext from './TouchAreaContext';

type TouchAreaProps = {
  children: React.ReactNode;

  /**
   * Somebody has begun to do something in here. It has to be the same function
   * all along, or everything in the area that can be pressed renders again
   */
  onTouch: () => void;

  style?: StyleProp<ViewStyle>;
};

/**
 * Hears of every touch in it before whatever is touched does, and takes none.
 *
 * A screen reader presses things without one: TalkBack sends a click and
 * VoiceOver an `accessibilityTap`, both straight to the control. Those reach it
 * by the context (`useNoticePress`), and only from inside the area, like a touch.
 * A page that's drawn beside it isn't heard in either way.
 */
function TouchArea({children, onTouch, style}: TouchAreaProps) {
  const noticeAround = useContext(TouchAreaContext);
  const notice = useCallback(() => {
    // The outermost area first, as with a touch.
    noticeAround();
    onTouch();
  }, [noticeAround, onTouch]);

  return (
    <TouchAreaContext.Provider value={notice}>
      <View
        style={style}
        onStartShouldSetResponderCapture={() => {
          onTouch();
          return false;
        }}>
        {children}
      </View>
    </TouchAreaContext.Provider>
  );
}

TouchArea.displayName = 'TouchArea';

export default TouchArea;
