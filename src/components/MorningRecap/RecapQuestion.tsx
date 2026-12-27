import React from 'react';
import {View} from 'react-native';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import CONST from '@src/CONST';
import type {RecapDrinkCount} from '@src/languages/params';
import type {DrinkKey} from '@src/types/onyx';
import {getQuestionMinHeight} from './recapDensity';
import type {RecapDensity} from './recapDensity';
import RecapDrinkChip from './RecapDrinkChip';
import RecapHeading from './RecapHeading';
import RecapTokens from './RecapTokens';

const CHIPS_IN_ROW = 3;

/** Why a tapped drink isn't added */
type RecapQuestionNotice = 'full' | 'unavailable';

type RecapQuestionProps = {
  /** "Anything between 21:00 and 22:55?" */
  title: string;

  /** The chips, in an order that stays. `other` gets a row of its own under them. */
  drinkKeys: DrinkKey[];

  /** What was added in this stretch, each type once */
  added: RecapDrinkCount[];

  /** The types that wouldn't fit in the session any more */
  fullKeys: DrinkKey[];

  /** Takes the place of the line under the question */
  notice?: RecapQuestionNotice;

  density: RecapDensity;

  onAdd: (drinkKey: DrinkKey) => void;
  onTakeBack: (drinkKey: DrinkKey) => void;

  /** The finger is down on a chip */
  onChipTouch?: (chip: View) => void;

  /** Any other value than before gives the focus back to the question */
  focusKey?: number;
};

/**
 * One stretch of the night the recap asks about, and what was added to it.
 * Whatever is added, taken back or refused, no chip and no token row moves.
 */
function RecapQuestion({
  title,
  drinkKeys,
  added,
  fullKeys,
  notice,
  density,
  onAdd,
  onTakeBack,
  onChipTouch,
  focusKey,
}: RecapQuestionProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isNarrow, isShort} = density;
  const {OTHER} = CONST.DRINKS.KEYS;

  const typeKeys = drinkKeys.filter(key => key !== OTHER);
  const rows: DrinkKey[][] = [];
  for (let start = 0; start < typeKeys.length; start += CHIPS_IN_ROW) {
    rows.push(typeKeys.slice(start, start + CHIPS_IN_ROW));
  }
  const hasOther = drinkKeys.includes(OTHER);
  const getCount = (drinkKey: DrinkKey) =>
    added.find(({key}) => key === drinkKey)?.count ?? 0;

  const hints: Array<{key: 'hint' | RecapQuestionNotice; text: string}> = [
    {key: 'hint', text: translate('morningRecap.question.hint')},
    {
      key: 'full',
      text: translate('morningRecap.question.full', {
        maxUnits: CONST.MAX_ALLOWED_UNITS,
      }),
    },
    {
      key: 'unavailable',
      text: translate('morningRecap.question.unavailable'),
    },
  ];
  const shownHint = notice ?? 'hint';
  const minHeight = getQuestionMinHeight(
    title,
    hints.map(({text}) => text),
    hasOther,
    density,
  );

  const getChipProps = (drinkKey: DrinkKey) => ({
    drinkKey,
    count: getCount(drinkKey),
    isFull: fullKeys.includes(drinkKey),
    density,
    onAdd,
    onTouch: onChipTouch,
  });

  return (
    <ScrollView
      // The whole recap scrolls too in a low window.
      nestedScrollEnabled
      alwaysBounceVertical={false}
      showsVerticalScrollIndicator={false}
      style={styles.flex1}
      contentContainerStyle={[
        styles.recapQuestion,
        isShort && styles.recapQuestionShort,
        styles.recapQuestionMinHeight(minHeight),
      ]}
      testID="recap-question">
      <RecapHeading
        shouldTakeFocus
        focusKey={focusKey}
        style={[
          styles.recapQuestionTitle,
          isNarrow && styles.recapQuestionTitleNarrow,
        ]}
        testID="recap-question-title">
        {title}
      </RecapHeading>
      <View
        accessibilityLiveRegion="polite"
        style={[
          styles.recapQuestionHint,
          isShort && styles.recapQuestionHintShort,
        ]}>
        {hints.map(({key, text}, index) => {
          const isShown = key === shownHint;
          return (
            <Text
              key={key}
              aria-hidden={!isShown}
              accessibilityElementsHidden={!isShown}
              importantForAccessibility={isShown ? 'auto' : 'no'}
              style={[
                styles.recapNote,
                styles.recapQuestionHintText,
                index > 0 && styles.recapQuestionHintOver,
                !isShown && styles.opacity0,
              ]}
              testID={isShown ? 'recap-question-hint' : undefined}>
              {text}
            </Text>
          );
        })}
      </View>
      <View
        style={[
          styles.recapQuestionGrid,
          isShort && styles.recapQuestionGridShort,
        ]}>
        {rows.map(row => (
          <View key={row[0]} style={styles.recapQuestionGridRow}>
            {row.map(drinkKey => (
              <RecapDrinkChip
                key={drinkKey}
                name={translate(findDrinkNameTranslationKey(drinkKey))}
                // eslint-disable-next-line react/jsx-props-no-spreading
                {...getChipProps(drinkKey)}
              />
            ))}
            {/* A type counted as 0 units has no chip. The others keep their width. */}
            {Array.from({length: CHIPS_IN_ROW - row.length}, (_, index) => (
              <View key={index} style={styles.flex1} />
            ))}
          </View>
        ))}
      </View>
      {!!hasOther && (
        <View style={styles.recapQuestionOther}>
          <RecapDrinkChip
            isFlat
            name={translate('morningRecap.question.somethingElse')}
            // eslint-disable-next-line react/jsx-props-no-spreading
            {...getChipProps(OTHER)}
          />
        </View>
      )}
      <RecapTokens tokens={added} density={density} onTakeBack={onTakeBack} />
    </ScrollView>
  );
}

RecapQuestion.displayName = 'RecapQuestion';

export default RecapQuestion;
export type {RecapQuestionNotice, RecapQuestionProps};
