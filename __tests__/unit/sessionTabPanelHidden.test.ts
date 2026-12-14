import {renderHook} from '@testing-library/react-native';
import {Platform} from 'react-native';
import useThemeStyles from '@hooks/useThemeStyles';

describe('sessionTabPanelHidden', () => {
  // On iOS a `display: none` subtree loses its native views, and
  // gesture-handler 2.28 does not bind its recognizers to the new ones
  // (software-mansion/react-native-gesture-handler#3937). The session screen's
  // wheel and swipe-to-remove went dead that way after a visit to the Details
  // tab. Jest resolves the iOS file, so this pins what iOS gets.
  it('keeps the native views on iOS: out of the way, unseen, untouchable', () => {
    const {result} = renderHook(() => useThemeStyles());
    const hidden = result.current.sessionTabPanelHidden;

    expect(Platform.OS).toBe('ios');
    expect(hidden).not.toHaveProperty('display');
    expect(hidden).toMatchObject({
      position: 'absolute',
      opacity: 0,
      pointerEvents: 'none',
    });
  });
});
