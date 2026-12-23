import {useContext, useLayoutEffect} from 'react';
import type {RefObject} from 'react';
import type {View} from 'react-native';
import {ScreenWrapperStatusContext} from '@components/ScreenWrapper';
import DomUtils from '@libs/DomUtils';

const TEXT_FIELD_TAGS = ['INPUT', 'TEXTAREA'];

/**
 * Custom React hook created to handle sync of focus on an element when the user navigates through the app with keyboard.
 * When the user navigates through the app using the arrows and then the tab button, the focus on the element and the native focus of the browser differs.
 * To maintain consistency when an element is focused in the app, the focus() method is additionally called on the focused element to eliminate the difference between native browser focus and application focus.
 */
const useSyncFocus = (
  ref: RefObject<View | null>,
  isFocused: boolean,
  shouldSyncFocus = true,
) => {
  // this hook can be used outside ScreenWrapperStatusContext (eg. in Popovers). So we to check if the context is present.
  // If we are outside context we don't have to look at transition status
  const contextValue = useContext(ScreenWrapperStatusContext);

  const didScreenTransitionEnd = contextValue
    ? contextValue.didScreenTransitionEnd
    : true;

  useLayoutEffect(() => {
    if (!isFocused || !shouldSyncFocus || !didScreenTransitionEnd) {
      return;
    }

    // The transition can end late (see ScreenWrapper), after a search field has
    // got the focus. Whoever is typing there must not lose it to a row.
    if (TEXT_FIELD_TAGS.includes(DomUtils.getActiveElement()?.tagName ?? '')) {
      return;
    }

    ref.current?.focus();
    // eslint-disable-next-line react-compiler/react-compiler, react-hooks/exhaustive-deps
  }, [didScreenTransitionEnd, isFocused, ref]);
};

export default useSyncFocus;
