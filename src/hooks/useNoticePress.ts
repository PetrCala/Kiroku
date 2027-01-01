import {useCallback, useContext} from 'react';
import type {GestureResponderEvent, NativeTouchEvent} from 'react-native';
import TouchAreaContext from '@components/TouchArea/TouchAreaContext';

type PressEvent = GestureResponderEvent | KeyboardEvent;

/**
 * Whether a finger or a mouse made this press. On a phone that one ends with the
 * touch, which says what was touched. In a browser it's a click that counts from
 * one. The click of TalkBack, the tap of VoiceOver and a press from the keyboard
 * have neither.
 */
function isFromTouch(event: PressEvent | undefined): boolean {
  if (!event || !('nativeEvent' in event)) {
    return false;
  }
  const nativeEvent = event.nativeEvent as
    (Partial<NativeTouchEvent> & {detail?: number}) | undefined;
  return !!nativeEvent?.changedTouches || !!nativeEvent?.detail;
}

/**
 * For whatever can be pressed. Call it first when it is, with the event: if there
 * was no touch, the areas around (`TouchArea`) hear of it here. They have heard
 * of a touch already, so for a tap it does nothing. Nothing renders for it.
 */
function useNoticePress(): (event?: PressEvent) => void {
  const notice = useContext(TouchAreaContext);
  return useCallback(
    event => {
      if (isFromTouch(event)) {
        return;
      }
      notice();
    },
    [notice],
  );
}

export default useNoticePress;
