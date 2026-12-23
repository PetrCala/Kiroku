import {useReducer} from 'react';
import useServingHistory from '@hooks/useServingHistory';
import useUsualDrinks from '@hooks/useUsualDrinks';
import {
  getLatestEntry,
  getNextServingStep,
  getQuickAddServing,
} from '@libs/SessionCapture';
import type {ServingDimension, StepDirection} from '@libs/SessionCapture';
import {getTypedBefore} from '@libs/ServingHistory';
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
 * @param wheelKey The drink type the wheel would be on without the pad. An open
 *   pad keeps its own, whatever is logged elsewhere in the meantime.
 * @param isActive Whether the controls are in front of the user. The pad
 *   closes when they no longer are.
 */
function useServingInput(
  session: DrinkingSession,
  wheelKey: DrinkKey | undefined,
  isActive: boolean,
) {
  const [state, dispatch] = useReducer(
    servingInputReducer,
    INITIAL_SERVING_INPUT,
  );
  const history = useServingHistory(session);
  const usualDrinks = useUsualDrinks();

  const drinkKey = state.pad?.drinkKey ?? wheelKey;
  const latestEntryId = drinkKey
    ? getLatestEntry(session, drinkKey)?.id
    : undefined;

  if (state.pad && !isActive) {
    dispatch({type: 'close', latestEntryId});
  }

  const offered = drinkKey
    ? getQuickAddServing(
        session,
        drinkKey,
        history.latestElsewhere[drinkKey],
        usualDrinks,
      )
    : undefined;
  if (!drinkKey || !offered) {
    return undefined;
  }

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
          [history.current, history.recent],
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
    pressKey: (key: ServingPadKey) => dispatch({type: 'press', key}),
    setValue: (value: number) => dispatch({type: 'set', value}),
    closePad: () => dispatch({type: 'close', latestEntryId}),
  };
}

export default useServingInput;
