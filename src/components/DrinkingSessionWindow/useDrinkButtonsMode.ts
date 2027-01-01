import {useEffect, useRef, useState} from 'react';
import CONST from '@src/CONST';

const {DRINK_BUTTONS_MODE_MS, DRINK_BUTTONS_DOUBLE_TAP_MS} = CONST.SESSION;

/** What a tap on a drink does besides adding one for the user. */
type DrinkButtonsMode = 'takeBack' | 'round';

type DrinkButtonsModeControls = {
  /** `null` while a tap adds a drink */
  mode: DrinkButtonsMode | null;

  /** A press of a pill: turn a mode on, or with `null` off. It does nothing as
   *  the second half of a double tap. */
  changeMode: (mode: DrinkButtonsMode | null) => void;

  /** End the mode because it has done what it was for, or ran out */
  finishMode: () => void;

  /** Something was done in the mode, so its time starts over */
  keepMode: () => void;

  /**
   * Whether a tap on a drink means what the button shows. Not right after the
   * mode ended by itself: the finger was on its way to a minus, or this is the
   * second half of the double tap that logged a round.
   */
  canTapDrink: () => boolean;
};

/**
 * "Take back" and "Round" on the drink buttons. One of them at a time, until
 * it's turned off, until a while without a tap, and until the buttons are left.
 *
 * @param isActive Whether the buttons are in front of the user
 * @param canLogRounds Whether there's anybody to log a round for. Once there
 *   isn't, a round that waits for its drink is off, and stays off when they
 *   come back.
 */
function useDrinkButtonsMode(
  isActive: boolean,
  canLogRounds: boolean,
): DrinkButtonsModeControls {
  const [mode, setMode] = useState<DrinkButtonsMode | null>(null);
  // Grows with everything done in the mode, and so starts its time over.
  const [activity, setActivity] = useState(0);
  const changedAt = useRef(0);
  const finishedAt = useRef(0);

  if (mode && (!isActive || (mode === 'round' && !canLogRounds))) {
    setMode(null);
  }

  const finishMode = () => {
    changedAt.current = Date.now();
    finishedAt.current = Date.now();
    setMode(null);
  };

  useEffect(() => {
    if (!mode) {
      return;
    }
    const timer = setTimeout(() => {
      changedAt.current = Date.now();
      finishedAt.current = Date.now();
      setMode(null);
    }, DRINK_BUTTONS_MODE_MS);
    return () => clearTimeout(timer);
  }, [mode, activity]);

  return {
    mode,
    changeMode: next => {
      if (Date.now() - changedAt.current < DRINK_BUTTONS_DOUBLE_TAP_MS) {
        return;
      }
      changedAt.current = Date.now();
      setMode(next);
    },
    finishMode,
    keepMode: () => setActivity(current => current + 1),
    canTapDrink: () =>
      Date.now() - finishedAt.current >= DRINK_BUTTONS_DOUBLE_TAP_MS,
  };
}

export default useDrinkButtonsMode;
export type {DrinkButtonsMode, DrinkButtonsModeControls};
