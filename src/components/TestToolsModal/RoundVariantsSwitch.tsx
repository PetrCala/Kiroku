import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useRoundVariants from '@hooks/useRoundVariants';
import useThemeStyles from '@hooks/useThemeStyles';
import {setRoundVariants} from '@userActions/RoundVariants';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {RoundVariants} from '@src/types/onyx';

type VariantChoice = {
  /** What names the choice in its test id */
  key: string;

  translationKey: TranslationPaths;

  /** What picking it sets */
  variants: RoundVariants;
};

const ROUND_CONTROL_CHOICES: VariantChoice[] = [
  {
    key: 'button',
    translationKey: 'testTools.roundVariants.button',
    variants: {roundControl: 'button'},
  },
  {
    key: 'scope',
    translationKey: 'testTools.roundVariants.scope',
    variants: {roundControl: 'scope'},
  },
];

const ABSENT_DRINKS_CHOICES: VariantChoice[] = [
  {
    key: 'step',
    translationKey: 'testTools.roundVariants.step',
    variants: {absentDrinks: 'step'},
  },
  {
    key: 'give',
    translationKey: 'testTools.roundVariants.give',
    variants: {absentDrinks: 'give'},
  },
];

/**
 * Switches between the round controls being compared (Sessions v2 W6b,
 * contract 2.6). A choice shows on the session screen at once. Goes away with
 * the variants that aren't picked.
 */
function RoundVariantsSwitch() {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {roundControl, absentDrinks} = useRoundVariants();

  const renderChoices = (
    label: TranslationPaths,
    choices: VariantChoice[],
    chosenKey: string,
  ) => (
    <View style={styles.gap1}>
      <Text style={styles.textMicroSupporting}>{translate(label)}</Text>
      <View
        style={[styles.flexRow, styles.gap2]}
        accessibilityRole={CONST.ROLE.RADIOGROUP}>
        {choices.map(choice => {
          const isChosen = choice.key === chosenKey;
          return (
            <PressableWithFeedback
              key={choice.key}
              accessibilityLabel={translate(choice.translationKey)}
              role={CONST.ROLE.RADIO}
              aria-checked={isChosen}
              onPress={() => setRoundVariants(choice.variants)}
              wrapperStyle={styles.flex1}
              style={[
                styles.captureChip,
                isChosen && styles.captureChipSelected,
              ]}
              testID={`round-variant-${choice.key}`}>
              <Text
                style={[
                  styles.captureChipText,
                  isChosen && styles.captureChipTextSelected,
                ]}>
                {translate(choice.translationKey)}
              </Text>
            </PressableWithFeedback>
          );
        })}
      </View>
    </View>
  );

  return (
    <View style={styles.gap2} testID="round-variants">
      <Text style={[styles.textNormal, styles.textStrong]}>
        {translate('testTools.roundVariants.title')}
      </Text>
      {renderChoices(
        'testTools.roundVariants.roundControl',
        ROUND_CONTROL_CHOICES,
        roundControl,
      )}
      {renderChoices(
        'testTools.roundVariants.absentDrinks',
        ABSENT_DRINKS_CHOICES,
        absentDrinks,
      )}
    </View>
  );
}

RoundVariantsSwitch.displayName = 'RoundVariantsSwitch';

export default RoundVariantsSwitch;
