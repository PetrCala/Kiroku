import React from 'react';
import {View} from 'react-native';
import type {EdgeInsets} from 'react-native-safe-area-context';
import Button from '@components/Button';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useServingHistory from '@hooks/useServingHistory';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {getServingLabelParams} from '@libs/SessionCapture';
import type {ServingDimension} from '@libs/SessionCapture';
import {getEntryServing, isSameServing} from '@libs/SessionEntries';
import type {DrinkServing, SessionEntryWithId} from '@libs/SessionEntries';
import {getTypedBefore} from '@libs/ServingHistory';
import {getServingValueFormat, isTypedTextOutOfRange} from '@libs/ServingInput';
import variables from '@styles/variables';
import type {DrinkingSession} from '@src/types/onyx';
import ServingPad, {fitServingPad} from './ServingPad';
import type {ServingPadLayout} from './ServingPad';
import ServingStepper from './ServingStepper';
import type {ServingDraftEditor} from './useServingDraft';

/** The sheet's own padding, above its title and under its buttons. */
const SHEET_PADDING_HEIGHT = 12 + 20;
/** The close button, or the drink's name where the phone's text is large. */
const TITLE_HEIGHT = Math.max(
  variables.iconSizeNormal + 2 * 8,
  variables.lineHeightXXXLarge,
);
/** "Serving", with the margins above and under it. */
const LABEL_HEIGHT = 12 + variables.microCapsLabelLineHeight + 6;
/** Cancel and Save, with the margin above them. */
const BUTTONS_HEIGHT = 16 + variables.componentSizeLarge;
/** Everything in the sheet but the pad. */
const AROUND_PAD_HEIGHT =
  SHEET_PADDING_HEIGHT +
  TITLE_HEIGHT +
  LABEL_HEIGHT +
  variables.servingStepperHeight +
  variables.servingPadInFlowGap +
  BUTTONS_HEIGHT;

/**
 * How tall the sheet may get while a serving is set in it: up to the status
 * bar. What is taken off besides is the padding the modal puts around a sheet
 * docked to the bottom.
 */
function getServingEditorMaxHeight(
  windowHeight: number,
  insets: Pick<EdgeInsets, 'top' | 'bottom'>,
): number {
  const paddingTop = variables.componentBorderRadiusLarge;
  const paddingBottom =
    insets.bottom === 0
      ? paddingTop
      : insets.bottom * variables.safeInsertPercentage;
  return windowHeight - insets.top - paddingTop - paddingBottom;
}

/**
 * What of the pad fits into the sheet. "Typed before" shows only where the
 * sheet has room for it at its usual height. The keys get lower only once the
 * sheet can't get any taller.
 */
function getServingEditorPadLayout(
  usualSheetHeight: number,
  maxSheetHeight: number,
): ServingPadLayout {
  const {hasRoomForTypedBefore} = fitServingPad(
    Math.min(usualSheetHeight, maxSheetHeight) - AROUND_PAD_HEIGHT,
  );
  const {keyHeight} = fitServingPad(maxSheetHeight - AROUND_PAD_HEIGHT);
  return {hasRoomForTypedBefore, keyHeight};
}

type DrinkServingEditorProps = {
  /** The logged drink the serving is for */
  drink: SessionEntryWithId;

  /** The session it is in */
  session: DrinkingSession;

  /** The serving being set, and what changes it */
  editor: ServingDraftEditor;

  /** The tallest the sheet gets when it shows everything about the drink */
  usualSheetHeight: number;

  /** The tallest it may get for the editor */
  maxSheetHeight: number;

  /** Called with a serving to give the drink, when it isn't the one it has */
  onSave: (serving: DrinkServing) => void;
};

/**
 * Sets a logged drink's serving to anything the presets don't cover, in the
 * drink's own sheet (docs/serving-input.md). It is the size and the strength
 * of the add panel, down to the number pad. The difference is Save: a drink
 * that is already logged changes once, when the user says so, and not with
 * every key.
 */
function DrinkServingEditor({
  drink,
  session,
  editor,
  usualSheetHeight,
  maxSheetHeight,
  onSave,
}: DrinkServingEditorProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {windowWidth} = useWindowDimensions();
  const history = useServingHistory(session);

  const {serving, pad, isUnfinished} = editor;
  const servingParams = getServingLabelParams(serving);
  const typedBefore = pad
    ? getTypedBefore(
        [history.current, history.recent],
        drink.key,
        pad.dimension,
        isUnfinished ? undefined : serving[pad.dimension],
      )
    : [];

  const save = () => {
    const current = getEntryServing(drink);
    if (!current || !isSameServing(serving, current)) {
      onSave(serving);
    }
    editor.drop();
  };

  const getStepperProps = (dimension: ServingDimension) => {
    const isSize = dimension === 'ml';
    const label = translate(
      isSize
        ? 'liveSessionScreen.sizeLabel'
        : 'liveSessionScreen.strengthLabel',
    );
    const value = translate(
      isSize
        ? 'liveSessionScreen.servingVolume'
        : 'liveSessionScreen.servingStrength',
      servingParams,
    );
    return {
      label,
      value,
      number: servingParams[dimension],
      typing:
        pad?.dimension === dimension
          ? {
              text: pad.text,
              isUnfinished,
              format: getServingValueFormat(dimension, translate),
            }
          : undefined,
      valueLabel: translate('liveSessionScreen.servingFieldLabel', {
        label,
        value,
      }),
      onDecrease: editor.getStepHandler(dimension, -1),
      onIncrease: editor.getStepHandler(dimension, 1),
      onValuePress: () => editor.togglePad(dimension),
      isNarrow: windowWidth < variables.servingStepperFullWidthBreakpoint,
    };
  };

  return (
    <ScrollView
      // Where all of it fits, a finger that slides on a held button must not
      // drag the sheet's content along: that would end the press.
      alwaysBounceVertical={false}
      contentContainerStyle={styles.ph4}
      testID="drink-serving-editor">
      <Text style={styles.captureSheetLabel}>
        {translate('liveSessionScreen.servingLabel')}
      </Text>
      <View style={styles.servingSteppers}>
        <ServingStepper
          // eslint-disable-next-line react/jsx-props-no-spreading -- the same for both steppers
          {...getStepperProps('ml')}
          decreaseLabel={translate('liveSessionScreen.smallerSize')}
          increaseLabel={translate('liveSessionScreen.largerSize')}
          testID="drink-sheet-size"
        />
        <ServingStepper
          // eslint-disable-next-line react/jsx-props-no-spreading -- the same for both steppers
          {...getStepperProps('abv')}
          decreaseLabel={translate('liveSessionScreen.weakerStrength')}
          increaseLabel={translate('liveSessionScreen.strongerStrength')}
          testID="drink-sheet-strength"
        />
      </View>
      {!!pad && (
        <ServingPad
          inFlowLayout={getServingEditorPadLayout(
            usualSheetHeight,
            maxSheetHeight,
          )}
          drinkKey={drink.key}
          dimension={pad.dimension}
          isOutOfRange={isTypedTextOutOfRange(pad)}
          decimalMark={getServingValueFormat('abv', translate).decimalMark}
          typedBefore={typedBefore}
          onKey={editor.pressKey}
          onPickValue={editor.setValue}
          onDone={editor.closePad}
        />
      )}
      <View style={[styles.flexRow, styles.gap2, styles.mt4]}>
        <Button
          large
          style={styles.flex1}
          text={translate('common.cancel')}
          onPress={editor.drop}
          testID="drink-sheet-serving-cancel"
        />
        <Button
          large
          success
          style={styles.flex1}
          text={translate('common.save')}
          isDisabled={isUnfinished}
          onPress={save}
          testID="drink-sheet-serving-save"
        />
      </View>
    </ScrollView>
  );
}

DrinkServingEditor.displayName = 'DrinkServingEditor';

export default DrinkServingEditor;
export {getServingEditorMaxHeight, getServingEditorPadLayout};
export type {DrinkServingEditorProps};
