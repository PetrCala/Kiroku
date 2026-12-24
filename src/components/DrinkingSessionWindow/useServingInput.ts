import {useReducer} from 'react';
import useServingHistory from '@hooks/useServingHistory';
import {
  getLatestEntry,
  getNextServingStep,
  getQuickAddServing,
} from '@libs/SessionCapture';
import type {ServingDimension, StepDirection} from '@libs/SessionCapture';
import {getLatestServing, getTypedBefore} from '@libs/ServingHistory';
import {
  getServingOnScreen,
  getServingToStep,
  INITIAL_SERVING_INPUT,
  isTypedTextUnfinished,
  servingInputReducer,
} from '@libs/ServingInput';
import type {ServingPadKey} from '@libs/ServingInput';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';

/**
 * The serving the session screen's add button logs, and every way to set it:
 * the steppers, the number pad and the values typed before. The rules are in
 * `ServingInput`; this ties them to the session and the drink on the wheel.
 *
 * @param isActive Whether the controls are in front of the user. The pad
 *   closes when they no longer are.
 */
function useServingInput(
  session: DrinkingSession,
  drinkKey: DrinkKey | undefined,
  isActive: boolean,
) {
  const [state, dispatch] = useReducer(
    servingInputReducer,
    INITIAL_SERVING_INPUT,
  );
  const history = useServingHistory(session);

  // The pad belongs to the drink it was opened for.
  if (state.pad && (!isActive || state.pad.drinkKey !== drinkKey)) {
    dispatch({
      type: 'close',
      latestEntryId: getLatestEntry(session, state.pad.drinkKey)?.id,
    });
  }

  const offered = drinkKey
    ? getQuickAddServing(
        session,
        drinkKey,
        getLatestServing(history.earlier, drinkKey),
      )
    : undefined;
  if (!drinkKey || !offered) {
    return undefined;
  }

  const latestEntryId = getLatestEntry(session, drinkKey)?.id;
  const context = {drinkKey, latestEntryId, offered};
  const serving = getServingOnScreen(state, context);
  const {pad} = state;
  const isUnfinished = isTypedTextUnfinished(pad);

  return {
    /** What the add button logs: always a serving it can */
    serving,

    pad,

    /** Whether the field being typed in is empty or out of range */
    isUnfinished,

    typedBefore: pad
      ? getTypedBefore(
          [history.current, history.earlier],
          drinkKey,
          pad.dimension,
          isUnfinished ? undefined : serving[pad.dimension],
        )
      : [],

    /** What a press of plus or minus does; none at the end of the steps */
    getStepHandler: (dimension: ServingDimension, direction: StepDirection) =>
      getNextServingStep(
        drinkKey,
        getServingToStep(state, dimension, context),
        dimension,
        direction,
      ) === undefined
        ? undefined
        : () => dispatch({type: 'step', dimension, direction, context}),

    togglePad: (dimension: ServingDimension) =>
      dispatch({type: 'toggle', dimension, context}),
    pressKey: (key: ServingPadKey) => dispatch({type: 'press', key, context}),
    setValue: (value: number) => dispatch({type: 'set', value, context}),
    closePad: () => dispatch({type: 'close', latestEntryId}),
  };
}

export default useServingInput;
