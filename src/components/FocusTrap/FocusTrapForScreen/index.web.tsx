import {useIsFocused} from '@react-navigation/native';
import FocusTrap from 'focus-trap-react';
import React from 'react';
import sharedTrapStack from '@components/FocusTrap/sharedTrapStack';
import canFocusInputOnScreenFocus from '@libs/canFocusInputOnScreenFocus';
import CONST from '@src/CONST';
import type FocusTrapProps from './FocusTrapProps';

function FocusTrapForScreen({children, focusTrapSettings}: FocusTrapProps) {
  const isFocused = useIsFocused();

  return (
    <FocusTrap
      active={focusTrapSettings?.active ?? true}
      paused={!isFocused}
      containerElements={
        focusTrapSettings?.containerElements?.length
          ? focusTrapSettings.containerElements
          : undefined
      }
      focusTrapOptions={{
        trapStack: sharedTrapStack,
        allowOutsideClick: true,
        // Fall back to the document body so the trap never throws when the
        // active screen has no tabbable node.
        fallbackFocus: document.body,
        delayInitialFocus: CONST.ANIMATED_TRANSITION,
        // Don't steal focus into inputs on touch devices (would pop the keyboard).
        initialFocus: () => (canFocusInputOnScreenFocus() ? undefined : false),
        ...(focusTrapSettings?.focusTrapOptions ?? {}),
      }}>
      {children}
    </FocusTrap>
  );
}

FocusTrapForScreen.displayName = 'FocusTrapForScreen';

export default FocusTrapForScreen;
