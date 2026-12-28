import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PlusCoin from '@components/Plus/PlusCoin';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {
  PLUS_PALETTE_IDS,
  PLUS_PALETTE_NAMES,
  PLUS_PALETTES,
} from '@libs/SessionColorPalettes';
import type {PlusPaletteId} from '@libs/SessionColorPalettes';
import variables from '@styles/variables';
import CONST from '@src/CONST';
import type {SessionColorPalette} from '@src/types/onyx';

const TONES: ReadonlyArray<keyof SessionColorPalette> = [
  'green',
  'yellow',
  'orange',
  'red',
  'black',
];

type PaletteRowProps = {
  name: string;

  /** Its five colors. Without them the row is about a palette yet to be mixed. */
  palette?: SessionColorPalette;

  isSelected: boolean;
  onPress: () => void;

  /** Opens the editor, for the palette somebody mixed. */
  onEdit?: () => void;
  isFirst?: boolean;
  testID: string;
};

function PaletteRow({
  name,
  palette,
  isSelected,
  onPress,
  onEdit,
  isFirst = false,
  testID,
}: PaletteRowProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();

  return (
    <View style={!isFirst && styles.plusHairline}>
      <PressableWithFeedback
        accessibilityLabel={name}
        role={palette ? CONST.ROLE.RADIO : CONST.ROLE.BUTTON}
        aria-checked={palette ? isSelected : undefined}
        onPress={onPress}
        style={styles.plusPaletteRow}
        testID={testID}>
        <Text
          style={[
            styles.textStrong,
            styles.flex1,
            !!onEdit && styles.plusPaletteNameWithEdit,
          ]}>
          {name}
        </Text>
        <View style={styles.plusPaletteSwatches}>
          {TONES.map(tone => (
            <View
              key={tone}
              style={[
                styles.plusPaletteSwatch,
                StyleUtils.getBackgroundColorStyle(
                  palette?.[tone] ?? theme.buttonDefaultBG,
                ),
              ]}
            />
          ))}
        </View>
        <View
          style={[styles.radioButton, isSelected && styles.plusRadioSelected]}
        />
      </PressableWithFeedback>
      {!!onEdit && (
        <PressableWithFeedback
          accessibilityLabel={translate('colorPaletteScreen.custom.edit')}
          role="button"
          onPress={onEdit}
          wrapperStyle={styles.plusPaletteEditPlace}
          style={styles.plusPaletteEdit}>
          <Icon
            src={KirokuIcons.Edit}
            fill={theme.icon}
            width={variables.iconSizeNormal}
            height={variables.iconSizeNormal}
          />
        </PressableWithFeedback>
      )}
    </View>
  );
}

PaletteRow.displayName = 'PaletteRow';

type PlusPaletteSectionProps = {
  /** The one the preview wears, whether it's theirs or only tried on. */
  selected: PlusPaletteId | null;
  onSelect: (id: PlusPaletteId) => void;

  /** The palette they mixed, if they did. */
  ownPalette: SessionColorPalette | null | undefined;
  isOwnSelected: boolean;
  onSelectOwn: () => void;
  onOpenEditor: () => void;
};

/**
 * The palettes that come with Kiroku Plus, and one's own (docs/premium.md,
 * 3.2). Everybody sees them and can try them on. What a tap means is up to the
 * screen.
 */
function PlusPaletteSection({
  selected,
  onSelect,
  ownPalette,
  isOwnSelected,
  onSelectOwn,
  onOpenEditor,
}: PlusPaletteSectionProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  return (
    <View style={styles.plusPalettes} testID="plus-palettes">
      <View style={styles.plusPaletteHeading}>
        <PlusCoin size={variables.iconSizeMedium} />
        <Text style={styles.textStrong} accessibilityRole="header">
          {translate('plus.palettes.section')}
        </Text>
      </View>
      <View style={styles.plusPaletteCard}>
        {PLUS_PALETTE_IDS.map((id, index) => (
          <PaletteRow
            key={id}
            name={PLUS_PALETTE_NAMES[id]}
            palette={PLUS_PALETTES[id]}
            isSelected={id === selected}
            onPress={() => onSelect(id)}
            isFirst={index === 0}
            testID={`plus-palette-${id}`}
          />
        ))}
        {ownPalette ? (
          <PaletteRow
            name={translate('colorPaletteScreen.custom.label')}
            palette={ownPalette}
            isSelected={isOwnSelected}
            onPress={onSelectOwn}
            onEdit={onOpenEditor}
            testID="plus-palette-own"
          />
        ) : (
          <PaletteRow
            name={translate('plus.member.mixPalette')}
            isSelected={false}
            onPress={onOpenEditor}
            testID="plus-palette-mix"
          />
        )}
      </View>
    </View>
  );
}

PlusPaletteSection.displayName = 'PlusPaletteSection';

export default PlusPaletteSection;
