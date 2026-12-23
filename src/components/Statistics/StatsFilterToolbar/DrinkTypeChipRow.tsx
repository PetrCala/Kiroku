import React, {useCallback} from 'react';
import PressableWithFeedback from '@components/Pressable/PressableWithFeedback';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {DRINK_KEY_LABEL, DRINK_KEY_ORDER} from '@libs/Statistics/drinkKeyMeta';
import variables from '@styles/variables';
import type {DrinkKey} from '@src/types/onyx/Drinks';

const DRINK_LABELS = DRINK_KEY_ORDER.map(key => ({
  key,
  labelKey: DRINK_KEY_LABEL[key],
}));

type Props = {
  value: ReadonlySet<DrinkKey>;
  onChange: (next: ReadonlySet<DrinkKey>) => void;
};

type ChipProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
};

function Chip({label, selected, onPress}: ChipProps) {
  const styles = useThemeStyles();
  const {appColor, border, text, textReversed} = useTheme();
  return (
    <PressableWithFeedback
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{selected}}
      onPress={onPress}
      style={[
        styles.filterPill,
        {
          backgroundColor: selected ? appColor : 'transparent',
          borderColor: selected ? appColor : border,
        },
      ]}>
      <Text
        color={selected ? textReversed : text}
        fontSize={variables.filterPillFontSize}>
        {label}
      </Text>
    </PressableWithFeedback>
  );
}

function DrinkTypeChipRow({value, onChange}: Props) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isAllSelected = value.size === 0;

  const toggle = useCallback(
    (key: DrinkKey) => {
      const next = new Set(value);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      onChange(next);
    },
    [value, onChange],
  );

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      // The row sits inside the statistics pager (react-native-pager-view),
      // which sets up no gesture coordination with nested scroll views. Letting
      // this row overscroll at its edge bleeds the residual drag into the
      // pager, nudging the whole tab. Pinning it to its content bounds keeps the
      // chip scroll fully isolated.
      bounces={false}
      overScrollMode="never"
      contentContainerStyle={styles.drinkTypeChipRow}
      accessibilityLabel={translate(
        'statistics.filters.a11y.drinkTypeChipRow',
      )}>
      <Chip
        key="all"
        label={translate('statistics.filters.drinkType.all')}
        selected={isAllSelected}
        onPress={() => onChange(new Set())}
      />
      {DRINK_LABELS.map(({key, labelKey}) => (
        <Chip
          key={key}
          label={translate(labelKey)}
          selected={value.has(key)}
          onPress={() => toggle(key)}
        />
      ))}
    </ScrollView>
  );
}

DrinkTypeChipRow.displayName = 'DrinkTypeChipRow';

export default DrinkTypeChipRow;
