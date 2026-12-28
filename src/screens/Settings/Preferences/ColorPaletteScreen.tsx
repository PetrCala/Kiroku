import React, {useEffect, useRef, useState} from 'react';
import {View} from 'react-native';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import Navigation from '@libs/Navigation/Navigation';
import ScreenWrapper from '@components/ScreenWrapper';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import useStyleUtils from '@hooks/useStyleUtils';
import ScrollView from '@components/ScrollView';
import Section from '@components/Section';
import Switch from '@components/Switch';
import Text from '@components/Text';
import {PressableWithFeedback} from '@components/Pressable';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PlusBadge from '@components/PlusBadge';
import useFeatureAccess from '@hooks/useFeatureAccess';
import usePlus from '@hooks/usePlus';
import * as Preferences from '@userActions/Preferences';
import type {SessionColorPalette} from '@src/types/onyx';
import type {PaletteId, PlusPaletteId} from '@libs/SessionColorPalettes';
import {
  PALETTE_IDS,
  PALETTES,
  DEFAULT_PALETTE_ID,
  getPaletteIdFromColors,
  getPlusPaletteIdFromColors,
  PLUS_PALETTE_NAMES,
  PLUS_PALETTES,
} from '@libs/SessionColorPalettes';
import useTheme from '@hooks/useTheme';
import ROUTES from '@src/ROUTES';
import KeepPaletteBar from './KeepPaletteBar';
import PaletteWeekPreview from './PaletteWeekPreview';
import PlusPaletteSection from './PlusPaletteSection';

const PREVIEW_KEYS: ReadonlyArray<keyof SessionColorPalette> = [
  'green',
  'yellow',
  'orange',
  'red',
  'black',
];

function ColorPaletteScreen() {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const preferences = useCurrentUserPreferences();
  const customAccess = useFeatureAccess('CUSTOM_COLOR_PALETTE');
  const {isPlanOn, canUse} = usePlus();
  const canWearPlus = canUse('EXTRA_PALETTES');
  // A palette of Kiroku Plus that's only tried on: the preview wears it, and
  // nothing is saved.
  const [lastTriedId, setTriedId] = useState<PlusPaletteId | null>(null);
  // They went to the plan's page to keep it. Saved once, when they have Plus.
  const isWanted = useRef(false);

  // Selection accent uses the app brand color (yellowStrong) so the picker stays
  // visually integrated with the rest of the app.
  const accent = theme.appColor;

  const activePalette = preferences?.session_color_palette;
  const matchedPresetId = getPaletteIdFromColors(activePalette);
  // One of the palettes that come with Kiroku Plus. It stays on when Plus ends,
  // and when the plan is off, though then it has no row of its own.
  const wornPlusId = getPlusPaletteIdFromColors(activePalette);
  // Once it's saved it's theirs, and no longer tried on.
  const triedId = lastTriedId === wornPlusId ? null : lastTriedId;
  // A defined palette that matches no preset means the user's custom slot is the
  // active one (getPaletteIdFromColors returns null in that case).
  const isPresetActive = !activePalette || matchedPresetId !== null;
  const isCustomActive = !isPresetActive && wornPlusId === null;
  const activePresetId = matchedPresetId ?? DEFAULT_PALETTE_ID;
  const customPalette = preferences?.custom_session_color_palette;

  // Which preset row reads as selected: none when the custom slot is active.
  const selectedPresetId =
    isPresetActive && triedId === null ? activePresetId : null;

  const activeColors =
    !isPresetActive && activePalette ? activePalette : PALETTES[activePresetId];
  const displayPalette = triedId ? PLUS_PALETTES[triedId] : activeColors;

  useEffect(() => {
    if (!isWanted.current || !canWearPlus || !triedId) {
      return;
    }
    isWanted.current = false;
    Preferences.updatePreferences({
      session_color_palette: PLUS_PALETTES[triedId],
    });
  }, [canWearPlus, triedId]);

  const onSelectPlusPalette = (id: PlusPaletteId) => {
    isWanted.current = false;
    setTriedId(canWearPlus ? null : id);
    if (canWearPlus && id !== wornPlusId) {
      Preferences.updatePreferences({session_color_palette: PLUS_PALETTES[id]});
    }
  };

  const onKeepTried = () => {
    if (!triedId) {
      return;
    }
    if (canWearPlus) {
      Preferences.updatePreferences({
        session_color_palette: PLUS_PALETTES[triedId],
      });
      return;
    }
    isWanted.current = true;
    Navigation.navigate(ROUTES.SETTINGS_PLUS.getRoute('palettes'));
  };

  const onSelectPalette = (id: PaletteId) => {
    setTriedId(null);
    if (isPresetActive && id === activePresetId) {
      return;
    }
    Preferences.updatePreferences({session_color_palette: PALETTES[id]});
  };

  // Select the saved custom palette as the active one (parallels onSelectPalette
  // but sources the colors from the custom slot).
  const onSelectCustom = () => {
    setTriedId(null);
    if (!customPalette || isCustomActive) {
      return;
    }
    Preferences.updatePreferences({session_color_palette: customPalette});
  };

  // Locked (Plus-gated, non-supporter) users are routed to the paywall; everyone
  // else opens the editor. Used by every entry point into the custom feature.
  const paywall = isPlanOn
    ? ROUTES.SETTINGS_PLUS.getRoute('custom_palette')
    : ROUTES.SETTINGS_SUPPORT;
  const onOpenCustom = () => {
    Navigation.navigate(
      customAccess.isLocked ? paywall : ROUTES.SETTINGS_COLOR_PALETTE_CUSTOM,
    );
  };

  const isUseOwnForOthersEnabled =
    preferences?.use_own_palette_for_others === true;

  const onToggleUseOwnForOthers = (next: boolean) => {
    if (next === isUseOwnForOthersEnabled) {
      return;
    }
    Preferences.updatePreferences({use_own_palette_for_others: next});
  };

  // The "Custom" entry. Three shapes: a locked upsell row (Plus-gated,
  // non-supporter), a split select/edit row once a custom palette is saved, or
  // a plain "create your own" row for first-time users. A trailing Plus badge
  // marks it as a premium feature when gates are active (it renders null
  // otherwise, so the row reads as free in production).
  const renderCustomRow = () => {
    if (customAccess.isLocked) {
      return (
        <PressableWithFeedback
          accessibilityLabel={translate('colorPaletteScreen.custom.label')}
          onPress={onOpenCustom}
          style={[
            styles.flexRow,
            styles.alignItemsCenter,
            styles.justifyContentBetween,
            styles.p4,
            styles.mb2,
            StyleUtils.getColorAccentRowStyle(null),
          ]}>
          <View style={[styles.flexColumn, styles.flex1]}>
            <Text style={[styles.textNormal, styles.textStrong]}>
              {translate('colorPaletteScreen.custom.label')}
            </Text>
            <Text style={[styles.textMicroSupporting, styles.mt1]}>
              {translate('colorPaletteScreen.custom.description')}
            </Text>
          </View>
          <PlusBadge locked />
        </PressableWithFeedback>
      );
    }

    if (customPalette) {
      // Split the row so the main area selects it (like the presets) and the
      // trailing button opens the editor.
      return (
        <View
          style={[
            styles.flexRow,
            styles.mb2,
            styles.overflowHidden,
            StyleUtils.getColorAccentRowStyle(isCustomActive ? accent : null),
          ]}>
          <PressableWithFeedback
            accessibilityLabel={translate('colorPaletteScreen.custom.select')}
            accessibilityState={{selected: isCustomActive}}
            onPress={onSelectCustom}
            wrapperStyle={styles.flex1}
            style={[
              styles.flex1,
              styles.flexRow,
              styles.alignItemsCenter,
              styles.justifyContentBetween,
              styles.p4,
            ]}>
            <View style={[styles.flexColumn, styles.flex1]}>
              <View style={[styles.flexRow, styles.alignItemsCenter]}>
                <Text style={[styles.textNormal, styles.textStrong]}>
                  {translate('colorPaletteScreen.custom.label')}
                </Text>
                <PlusBadge locked={false} />
              </View>
              <Text style={[styles.textMicroSupporting, styles.mt1]}>
                {translate('colorPaletteScreen.custom.description')}
              </Text>
              <View style={[styles.flexRow, styles.mt2]}>
                {PREVIEW_KEYS.map(key => (
                  <View
                    key={key}
                    style={[
                      styles.palettePreviewSwatch,
                      StyleUtils.getBackgroundColorStyle(customPalette[key]),
                      StyleUtils.getDerivedSwatchBorderStyle(
                        customPalette[key],
                      ),
                    ]}
                  />
                ))}
              </View>
            </View>
            {isCustomActive ? (
              <Icon
                src={KirokuIcons.Checkmark}
                fill={accent}
                width={20}
                height={20}
              />
            ) : null}
          </PressableWithFeedback>
          <PressableWithFeedback
            accessibilityLabel={translate('colorPaletteScreen.custom.edit')}
            role="button"
            onPress={onOpenCustom}
            wrapperStyle={styles.alignSelfStretch}
            style={[
              styles.flex1,
              styles.alignItemsCenter,
              styles.justifyContentCenter,
              styles.ph4,
            ]}>
            <Icon
              src={KirokuIcons.Edit}
              fill={theme.icon}
              width={20}
              height={20}
            />
          </PressableWithFeedback>
        </View>
      );
    }

    // First-time users: no palette to select yet, so the whole row navigates to
    // the editor to create one.
    return (
      <PressableWithFeedback
        accessibilityLabel={translate('colorPaletteScreen.custom.label')}
        onPress={onOpenCustom}
        style={[
          styles.flexRow,
          styles.alignItemsCenter,
          styles.justifyContentBetween,
          styles.p4,
          styles.mb2,
          StyleUtils.getColorAccentRowStyle(null),
        ]}>
        <View style={[styles.flexColumn, styles.flex1]}>
          <View style={[styles.flexRow, styles.alignItemsCenter]}>
            <Text style={[styles.textNormal, styles.textStrong]}>
              {translate('colorPaletteScreen.custom.label')}
            </Text>
            <PlusBadge locked={false} />
          </View>
          <Text style={[styles.textMicroSupporting, styles.mt1]}>
            {translate('colorPaletteScreen.custom.description')}
          </Text>
          <Text style={[styles.textMicroSupporting, styles.mt2]}>
            {translate('colorPaletteScreen.custom.createYourOwn')}
          </Text>
        </View>
        <Icon
          src={KirokuIcons.ArrowRight}
          fill={theme.icon}
          width={20}
          height={20}
          additionalStyles={[styles.ml2]}
        />
      </PressableWithFeedback>
    );
  };

  return (
    <ScreenWrapper testID={ColorPaletteScreen.displayName}>
      <HeaderWithBackButton
        title={translate('colorPaletteScreen.title')}
        shouldShowBackButton
        onBackButtonPress={() => Navigation.goBack()}
        onCloseButtonPress={() => Navigation.dismissModal()}
      />
      <ScrollView
        style={[styles.flexGrow1, styles.mnw100]}
        stickyHeaderIndices={[1]}>
        <Section
          title={translate('colorPaletteScreen.title')}
          titleStyles={styles.textStrong}
          subtitle={translate('colorPaletteScreen.description')}
          subtitleMuted
          isCentralPane>
          <View />
        </Section>
        <PaletteWeekPreview palette={displayPalette} />
        <View style={[styles.ph5, styles.pt3]}>
          <View
            style={[
              styles.flexRow,
              styles.alignItemsCenter,
              styles.justifyContentBetween,
              styles.mb4,
            ]}>
            <View style={[styles.flexColumn, styles.flex1, styles.mr3]}>
              <Text style={[styles.textNormal, styles.textStrong]}>
                {translate('colorPaletteScreen.useOwnPaletteForOthers.label')}
              </Text>
              <Text style={[styles.textMicroSupporting, styles.mt1]}>
                {translate(
                  'colorPaletteScreen.useOwnPaletteForOthers.description',
                )}
              </Text>
            </View>
            <Switch
              accessibilityLabel={translate(
                'colorPaletteScreen.useOwnPaletteForOthers.label',
              )}
              isOn={isUseOwnForOthersEnabled}
              onToggle={onToggleUseOwnForOthers}
            />
          </View>
          <View>
            {PALETTE_IDS.map(id => {
              const palette = PALETTES[id];
              const isActive = id === selectedPresetId;
              const paletteName = translate(
                `colorPaletteScreen.palettes.${id}` as const,
              );
              const paletteDescription = translate(
                `colorPaletteScreen.descriptions.${id}` as const,
              );
              return (
                <PressableWithFeedback
                  key={id}
                  accessibilityLabel={paletteName}
                  accessibilityState={{selected: isActive}}
                  onPress={() => onSelectPalette(id)}
                  style={[
                    styles.flexRow,
                    styles.alignItemsCenter,
                    styles.justifyContentBetween,
                    styles.p4,
                    styles.mb2,
                    StyleUtils.getColorAccentRowStyle(isActive ? accent : null),
                  ]}>
                  <View style={[styles.flexColumn, styles.flex1]}>
                    <Text style={[styles.textNormal, styles.textStrong]}>
                      {paletteName}
                    </Text>
                    <Text style={[styles.textMicroSupporting, styles.mt1]}>
                      {paletteDescription}
                    </Text>
                    <View style={[styles.flexRow, styles.mt2]}>
                      {PREVIEW_KEYS.map(key => (
                        <View
                          key={key}
                          style={[
                            styles.palettePreviewSwatch,
                            StyleUtils.getBackgroundColorStyle(palette[key]),
                            StyleUtils.getDerivedSwatchBorderStyle(
                              palette[key],
                            ),
                          ]}
                        />
                      ))}
                    </View>
                  </View>
                  {!!isActive && (
                    <Icon
                      src={KirokuIcons.Checkmark}
                      fill={accent}
                      width={20}
                      height={20}
                    />
                  )}
                </PressableWithFeedback>
              );
            })}
            {!!isPlanOn && (
              <PlusPaletteSection
                selected={triedId ?? wornPlusId}
                onSelect={onSelectPlusPalette}
                ownPalette={customPalette}
                isOwnSelected={triedId ? false : isCustomActive}
                onSelectOwn={onSelectCustom}
                onOpenEditor={onOpenCustom}
              />
            )}
            {!isPlanOn && customAccess.isAvailable ? renderCustomRow() : null}
          </View>
        </View>
      </ScrollView>
      {triedId !== null && (
        <KeepPaletteBar
          name={PLUS_PALETTE_NAMES[triedId]}
          onKeep={onKeepTried}
        />
      )}
    </ScreenWrapper>
  );
}

ColorPaletteScreen.displayName = 'ColorPaletteScreen';
export default ColorPaletteScreen;
