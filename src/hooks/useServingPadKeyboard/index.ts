import {useEffect, useRef} from 'react';
import {DECIMAL_KEY, DELETE_KEY, DIGITS} from '@libs/ServingInput';
import type {ServingPadKey} from '@libs/ServingInput';
import type UseServingPadKeyboard from './types';

/** Where typing belongs to something else: a text field, or a dialog on top. */
const OTHER_TYPING_TARGETS = 'input, textarea, select, [aria-modal="true"]';

function isTypingElsewhere(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || !!target.closest(OTHER_TYPING_TARGETS))
  );
}

/** Both decimal marks work, whichever the language or the keyboard uses. */
const DECIMAL_MARKS = ['.', ','];
const DONE_KEYS = ['Enter', 'Escape'];

function toPadKey(key: string): ServingPadKey | undefined {
  if (key === 'Backspace') {
    return DELETE_KEY;
  }
  if (DECIMAL_MARKS.includes(key)) {
    return DECIMAL_KEY;
  }
  return DIGITS.find(digit => digit === key);
}

/**
 * Lets the keyboard type on the number pad while it is open: digits, a decimal
 * mark and Backspace, with Enter and Escape to close it.
 *
 * It listens ahead of everything else on the page. Enter would otherwise press
 * whatever was clicked last, and Escape would leave the screen.
 */
const useServingPadKeyboard: UseServingPadKeyboard = ({onKey, onDone}) => {
  const handlers = useRef({onKey, onDone});

  useEffect(() => {
    handlers.current = {onKey, onDone};
  }, [onKey, onDone]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        isTypingElsewhere(event.target) ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      const padKey = toPadKey(event.key);
      const isDone = DONE_KEYS.includes(event.key);
      if (!padKey && !isDone) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (padKey) {
        handlers.current.onKey(padKey);
      } else if (!event.repeat) {
        handlers.current.onDone();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);
};

export default useServingPadKeyboard;
