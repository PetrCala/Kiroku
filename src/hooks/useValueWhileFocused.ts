import {useIsFocused} from '@react-navigation/native';
import {useState} from 'react';

/**
 * `value` as it was when the screen lost the focus, and the current one again
 * from the first render that has it back.
 *
 * For what is expensive to follow behind another screen. On native a blurred
 * tab is frozen and gets there by itself, but nothing freezes on the web.
 */
function useValueWhileFocused<TValue>(value: TValue): TValue {
  const isFocused = useIsFocused();
  const [held, setHeld] = useState<{value: TValue}>({value});
  if (isFocused && held.value !== value) {
    setHeld({value});
  }
  return isFocused ? value : held.value;
}

export default useValueWhileFocused;
