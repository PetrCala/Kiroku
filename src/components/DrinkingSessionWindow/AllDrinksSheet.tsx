import React, {useState} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Modal from '@components/Modal';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import useDrinkProfile from '@hooks/useDrinkProfile';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import {rankDrinkKeys} from '@libs/DrinkRanking';
import {getServingLabelParams} from '@libs/SessionCapture';
import {getDrinkServings} from '@libs/SessionEntries';
import type {DrinkServing} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';

const TYPE_ICON_SIZE = 22;
const TYPE_ICON_SIZE_SMALL = 18;
/** The sheet never covers more of the screen than this share of its height. */
const MAX_HEIGHT_RATIO = 0.88;
const MINUTES_PER_HOUR = 60;

type AllDrinksSheetProps = {
  /** Whether the sheet is open */
  isVisible: boolean;

  /** Close the sheet without logging anything */
  onClose: () => void;

  /** The session the drink goes into */
  session: DrinkingSession;

  /** Log one drink of a type and serving, this many minutes back from now */
  onAdd: (
    drinkKey: DrinkKey,
    serving: DrinkServing,
    minutesAgo: number,
  ) => void;
};

/**
 * Every drink type with every serving it offers, each one a button that logs
 * the drink and closes the sheet. This is where a drink goes when the capture
 * bar's buttons do not cover it: a type that is not one of the usuals, a
 * serving not had yet tonight, or a drink from a while ago.
 *
 * "When" is picked first, if at all, because it is the one choice that is not
 * the last tap. It only shows while the session runs: its offsets count back
 * from now, which says nothing about a night being entered after the fact.
 * There a drink lands on the session's own time and is moved from the drink
 * itself.
 */
function AllDrinksSheet({
  isVisible,
  onClose,
  session,
  onAdd,
}: AllDrinksSheetProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const drinkProfile = useDrinkProfile();
  const {windowHeight} = useWindowDimensions();
  const [minutesAgo, setMinutesAgo] = useState(0);

  const canPickWhen = !!session.ongoing;
  const drinkKeys = rankDrinkKeys(drinkProfile, session);

  // Each opening starts from "now": the time picked for one drink is not a
  // prediction of the next one's.
  const close = () => {
    setMinutesAgo(0);
    onClose();
  };

  const offsetLabel = (minutes: number) => {
    if (minutes === 0) {
      return translate('liveSessionScreen.justNow');
    }
    return minutes % MINUTES_PER_HOUR === 0
      ? translate('liveSessionScreen.hoursAgo', {
          hours: minutes / MINUTES_PER_HOUR,
        })
      : translate('liveSessionScreen.minutesAgo', {minutes});
  };

  return (
    <Modal
      isVisible={isVisible}
      onClose={close}
      type={CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED}
      shouldUseGlassBackground>
      <View
        style={[
          styles.pt3,
          styles.pb5,
          {maxHeight: windowHeight * MAX_HEIGHT_RATIO},
        ]}
        testID="all-drinks-sheet">
        <View
          style={[
            styles.flexRow,
            styles.alignItemsCenter,
            styles.justifyContentBetween,
            styles.ph4,
          ]}>
          <Text style={[styles.textHeadline, styles.flex1, styles.mr2]}>
            {translate('liveSessionScreen.addDrinkSheetTitle')}
          </Text>
          <PressableWithFeedback
            accessibilityLabel={translate('common.close')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={close}
            style={styles.p2}>
            <Icon src={KirokuIcons.Close} fill={theme.icon} />
          </PressableWithFeedback>
        </View>
        <ScrollView contentContainerStyle={styles.ph4}>
          {!!canPickWhen && (
            <>
              <Text style={styles.captureSheetLabel}>
                {translate('liveSessionScreen.whenLabel')}
              </Text>
              <View style={styles.captureChipRow}>
                {CONST.SESSION.RETRO_ADD_OFFSETS_MINUTES.map(
                  (minutes, index) => {
                    const isSelected = minutes === minutesAgo;
                    return (
                      <PressableWithFeedback
                        key={minutes}
                        accessibilityLabel={offsetLabel(minutes)}
                        accessibilityRole={CONST.ROLE.BUTTON}
                        accessibilityState={{selected: isSelected}}
                        onPress={() => setMinutesAgo(minutes)}
                        wrapperStyle={styles.captureChipWrapper}
                        style={[
                          styles.captureChip,
                          isSelected && styles.captureChipSelected,
                        ]}
                        testID={`all-drinks-when-${index}`}>
                        <Text
                          style={[
                            styles.captureChipText,
                            isSelected && styles.captureChipTextSelected,
                          ]}
                          numberOfLines={2}>
                          {offsetLabel(minutes)}
                        </Text>
                      </PressableWithFeedback>
                    );
                  },
                )}
              </View>
            </>
          )}
          <Text style={styles.captureSheetLabel}>
            {translate('liveSessionScreen.drinkAndServingLabel')}
          </Text>
          <View style={styles.gap2}>
            {drinkKeys.map(drinkKey => {
              const drinkName = translate(
                findDrinkNameTranslationKey(drinkKey),
              );
              const icon = DrinkData.find(
                drink => drink.key === drinkKey,
              )?.icon;
              const iconSize =
                drinkKey === CONST.DRINKS.KEYS.SMALL_BEER
                  ? TYPE_ICON_SIZE_SMALL
                  : TYPE_ICON_SIZE;
              return (
                <View
                  key={drinkKey}
                  style={[
                    styles.flexRow,
                    styles.alignItemsCenter,
                    styles.gap2,
                  ]}>
                  <View style={styles.captureSheetDrink}>
                    {!!icon && (
                      <Icon
                        src={icon}
                        width={iconSize}
                        height={iconSize}
                        fill={theme.text}
                      />
                    )}
                    <Text
                      style={[styles.textStrong, styles.flex1]}
                      numberOfLines={2}>
                      {drinkName}
                    </Text>
                  </View>
                  <View style={[styles.flex1, styles.flexRow, styles.gap1]}>
                    {getDrinkServings(drinkKey).map((serving, index) => {
                      const params = getServingLabelParams(serving);
                      return (
                        <PressableWithFeedback
                          key={`${serving.ml}-${serving.abv}`}
                          accessibilityLabel={translate(
                            'liveSessionScreen.addDrinkWithServing',
                            {
                              drink: drinkName,
                              serving: translate(
                                'liveSessionScreen.serving',
                                params,
                              ),
                            },
                          )}
                          accessibilityRole={CONST.ROLE.BUTTON}
                          onPress={() => {
                            onAdd(drinkKey, serving, minutesAgo);
                            close();
                          }}
                          wrapperStyle={styles.captureChipWrapper}
                          style={[
                            styles.capturePill,
                            // The first serving is the type's default, the
                            // one a plain tap on a usual button logs.
                            index === 0 && styles.capturePillDefault,
                          ]}
                          testID={`all-drinks-${drinkKey}-${index}`}>
                          <Text
                            style={styles.capturePillVolume}
                            numberOfLines={1}>
                            {translate(
                              'liveSessionScreen.servingVolume',
                              params,
                            )}
                          </Text>
                          <Text
                            style={styles.capturePillStrength}
                            numberOfLines={1}>
                            {translate(
                              'liveSessionScreen.servingStrength',
                              params,
                            )}
                          </Text>
                        </PressableWithFeedback>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

AllDrinksSheet.displayName = 'AllDrinksSheet';

export default AllDrinksSheet;
export type {AllDrinksSheetProps};
