import {useState} from 'react';
import {getNextServingStep} from '@libs/SessionCapture';
import type {ServingDimension, StepDirection} from '@libs/SessionCapture';
import {getEntryServing, isSameServing} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {
  getServingOnScreen,
  getServingToStep,
  isTypedTextUnfinished,
  openServingDraft,
  servingInputReducer,
} from '@libs/ServingInput';
import type {
  ServingDraft,
  ServingInputAction,
  ServingPadKey,
} from '@libs/ServingInput';

/**
 * The serving of a logged drink while it is being changed in the drink's
 * sheet, and every way to change it. The rules are the add panel's
 * (`ServingInput`); what differs is that nothing applies until it is saved.
 *
 * A draft belongs to one drink. It is dropped when the sheet is about another
 * one or the drink is gone, and when the sheet opens again. While the sheet
 * slides away the draft stays, so the sheet doesn't change on its way out.
 *
 * @param entry The drink the sheet is about
 */
function useServingDraft(
  entry: SessionEntryWithId | undefined,
  isSheetVisible: boolean,
) {
  const [draft, setDraft] = useState<ServingDraft | null>(null);
  const [wasSheetVisible, setWasSheetVisible] = useState(isSheetVisible);

  if (isSheetVisible !== wasSheetVisible) {
    setWasSheetVisible(isSheetVisible);
  }
  const isReopened = isSheetVisible && !wasSheetVisible;
  if (draft && (isReopened || draft.context.latestEntryId !== entry?.id)) {
    setDraft(null);
  }

  const change = (action: ServingInputAction) =>
    setDraft(
      current =>
        current && {
          ...current,
          input: servingInputReducer(current.input, action),
        },
    );
  const drop = () => setDraft(null);

  const getEditor = ({context, input}: ServingDraft) => ({
    /** What Save takes: always a serving a drink can have */
    serving: getServingOnScreen(input, context),

    /** Whether that is another serving than the drink had at the start */
    isChanged: !isSameServing(
      getServingOnScreen(input, context),
      context.offered,
    ),

    pad: input.pad,

    /** Whether the field being typed in is empty or out of range */
    isUnfinished: isTypedTextUnfinished(input.pad),

    /** What a press of plus or minus does; none at the end of the steps */
    getStepHandler: (dimension: ServingDimension, direction: StepDirection) =>
      getNextServingStep(
        context.drinkKey,
        getServingToStep(input, dimension, context),
        dimension,
        direction,
      ) === undefined
        ? undefined
        : () => change({type: 'step', dimension, direction, context}),

    togglePad: (dimension: ServingDimension) =>
      change({type: 'toggle', dimension, context}),
    pressKey: (key: ServingPadKey) => change({type: 'press', key}),
    setValue: (value: number) => change({type: 'set', value}),
    closePad: () =>
      change({type: 'close', latestEntryId: context.latestEntryId}),

    /** Leave the editor; what was changed in it is gone */
    drop,
  });

  return {
    /** Start changing the serving of a drink, from the one it has */
    open: (drink: SessionEntryWithId) => {
      const serving = getEntryServing(drink);
      if (serving) {
        setDraft(openServingDraft(drink, serving));
      }
    },

    /** The draft and what changes it, while there is one */
    editor: draft ? getEditor(draft) : undefined,

    /**
     * Go one level back: from the pad to the steppers, and from those out of
     * the editor. False when there is nothing to leave but the sheet.
     */
    stepOut: (): boolean => {
      if (!draft) {
        return false;
      }
      if (draft.input.pad) {
        change({type: 'close', latestEntryId: draft.context.latestEntryId});
      } else {
        drop();
      }
      return true;
    },
  };
}

type ServingDraftEditor = NonNullable<
  ReturnType<typeof useServingDraft>['editor']
>;

export default useServingDraft;
export type {ServingDraftEditor};
