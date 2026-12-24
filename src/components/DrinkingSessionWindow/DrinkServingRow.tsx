import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {getServingChoices, getServingLabelParams} from '@libs/SessionCapture';
import {isSameServing} from '@libs/SessionEntries';
import type {DrinkServing, SessionEntryWithId} from '@libs/SessionEntries';
import CONST from '@src/CONST';

type ServingChipProps = {
  /** The two lines of the chip: a size over a strength */
  title: string;
  detail: string;

  accessibilityLabel: string;
  isSelected: boolean;
  onPress: () => void;
  testID: string;
};

type DrinkServingRowProps = {
  /** The logged drink whose serving the row shows */
  drink: SessionEntryWithId;

  /** Called with the preset that was tapped, unless the drink is on it */
  onPick: (serving: DrinkServing) => void;

  /** Set a serving that is none of the presets */
  onCustomPress: () => void;
};

function ServingChip({
  title,
  detail,
  accessibilityLabel,
  isSelected,
  onPress,
  testID,
}: ServingChipProps) {
  const styles = useThemeStyles();

  return (
    <PressableWithFeedback
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={CONST.ROLE.BUTTON}
      accessibilityState={{selected: isSelected}}
      onPress={onPress}
      wrapperStyle={styles.captureChipWrapper}
      style={[
        styles.captureChip,
        styles.captureServingChip,
        isSelected && styles.captureChipSelected,
      ]}
      testID={testID}>
      <Text
        style={[
          styles.captureChipText,
          isSelected && styles.captureChipTextSelected,
        ]}
        numberOfLines={1}>
        {title}
      </Text>
      <Text
        style={[
          styles.captureChipDetail,
          isSelected && styles.captureChipTextSelected,
        ]}
        numberOfLines={1}>
        {detail}
      </Text>
    </PressableWithFeedback>
  );
}

/**
 * The serving of a logged drink in its sheet: the presets of its type, which
 * apply as they are tapped, and a last slot for anything else. That one shows
 * the drink's own serving when it is none of the presets, and opens the editor
 * either way (`DrinkServingEditor`). Always the same number of slots, so the
 * presets stay where they are.
 */
function DrinkServingRow({drink, onPick, onCustomPress}: DrinkServingRowProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {presets, current, isCustom} = getServingChoices(drink);
  const customParams =
    current && isCustom ? getServingLabelParams(current) : undefined;

  return (
    <>
      <Text style={styles.captureSheetLabel}>
        {translate('liveSessionScreen.servingLabel')}
      </Text>
      <View style={styles.captureChipRow}>
        {presets.map((serving, index) => {
          const isSelected = !!current && isSameServing(serving, current);
          const params = getServingLabelParams(serving);
          return (
            <ServingChip
              key={`${serving.ml}-${serving.abv}`}
              title={translate('liveSessionScreen.servingVolume', params)}
              detail={translate('liveSessionScreen.servingStrength', params)}
              accessibilityLabel={translate(
                'liveSessionScreen.serving',
                params,
              )}
              isSelected={isSelected}
              onPress={() => {
                if (isSelected) {
                  return;
                }
                onPick(serving);
              }}
              testID={`drink-sheet-serving-${index}`}
            />
          );
        })}
        {!!current && (
          <ServingChip
            title={
              customParams
                ? translate('liveSessionScreen.servingVolume', customParams)
                : translate('liveSessionScreen.customServing')
            }
            detail={
              customParams
                ? translate('liveSessionScreen.servingStrength', customParams)
                : translate('liveSessionScreen.customServingUnits')
            }
            accessibilityLabel={
              customParams
                ? translate(
                    'liveSessionScreen.customServingValueLabel',
                    customParams,
                  )
                : translate('liveSessionScreen.customServingLabel')
            }
            isSelected={isCustom}
            onPress={onCustomPress}
            testID="drink-sheet-serving-custom"
          />
        )}
      </View>
    </>
  );
}

ServingChip.displayName = 'ServingChip';
DrinkServingRow.displayName = 'DrinkServingRow';

export default DrinkServingRow;
export type {DrinkServingRowProps};
