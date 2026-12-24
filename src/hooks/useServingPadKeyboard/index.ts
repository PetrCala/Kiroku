import {useEffect, useRef} from 'react';
import {DECIMAL_KEY, DELETE_KEY, DIGITS} from '@libs/ServingInput';
import type {ServingPadKey} from '@libs/ServingInput';
import type UseServingPadKeyboard from './types';

const TEXT_FIELDS = 'input, textarea, select';
const DIALOG = '[aria-modal="true"]';

/**
 * Whether typing belongs to something else: a text field, or a dialog on top.
 * The dialog the pad itself is in, a drink's sheet, is not on top of it.
 */
function isTypingElsewhere(target: EventTarget | null, pad: unknown): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.isContentEditable || target.closest(TEXT_FIELDS)) {
    return true;
  }
  const dialog = target.closest(DIALOG);
  return !!dialog && !(pad instanceof HTMLElement && dialog.contains(pad));
}

/** Both decimal marks work, whichever the language or the keyboard uses. */
const DECIMAL_MARKS = ['.', ','];
const ESCAPE_KEY = 'Escape';
const DONE_KEYS = ['Enter', ESCAPE_KEY];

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
 * Keeps the release of an Escape that closed the pad from the page. A modal
 * closes on the release, so the same press would close the sheet the pad is in
 * too, and by then the pad is gone and hears nothing.
 */
function swallowEscapeRelease() {
  const onKeyUp = (event: KeyboardEvent) => {
    if (event.key === ESCAPE_KEY) {
      event.stopPropagation();
      stop();
    }
  };
  // The release never comes when the window loses focus first. An Escape that
  // is pressed anew says the same; one that repeats is still held.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === ESCAPE_KEY && !event.repeat) {
      stop();
    }
  };
  function stop() {
    window.removeEventListener('keyup', onKeyUp, true);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('blur', stop);
  }

  window.addEventListener('keyup', onKeyUp, true);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('blur', stop);
}

/**
 * Lets the keyboard type on the number pad while it is open: digits, a decimal
 * mark and Backspace, with Enter and Escape to close it.
 *
 * It listens ahead of everything else on the page. Enter would otherwise press
 * whatever was clicked last, and Escape would leave the screen.
 */
const useServingPadKeyboard: UseServingPadKeyboard = ({
  padRef,
  onKey,
  onDone,
}) => {
  const handlers = useRef({onKey, onDone});

  useEffect(() => {
    handlers.current = {onKey, onDone};
  }, [onKey, onDone]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        isTypingElsewhere(event.target, padRef.current) ||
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
        if (event.key === ESCAPE_KEY) {
          swallowEscapeRelease();
        }
        handlers.current.onDone();
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [padRef]);
};

export default useServingPadKeyboard;
