import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import Text from '@components/Text';
import useDrinkProfile from '@hooks/useDrinkProfile';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getContrastRatio} from '@libs/Color';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import {rankDrinkKeys} from '@libs/DrinkRanking';
import {getSessionEntries} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {DrinkingSession, DrinkKey} from '@src/types/onyx';

const TALLY_ICON_SIZE = 16;
const TALLY_ICON_SIZE_SMALL = 13;

type SessionSummaryRowProps = {
  /** The session on screen */
  session: DrinkingSession;

  /** The session's units so far */
  totalUnits: number;

  /** The colour of the scale at this many units */
  unitsColor: string;
};

/** How many drinks of each type the session holds; types with none are absent. */
function countDrinksByType(
  session: DrinkingSession,
): Partial<Record<DrinkKey, number>> {
  const counts: Partial<Record<DrinkKey, number>> = {};
  for (const entry of getSessionEntries(session)) {
    counts[entry.key] = (counts[entry.key] ?? 0) + entry.count;
  }
  return counts;
}

/**
 * The session at a glance, in one row under the header: the units so far, and
 * how many drinks of each type make them up.
 *
 * The types follow the user's own order (`rankDrinkKeys`), the same one the
 * session detail page's breakdown uses, and only the types the session holds
 * are listed, so an evening of beer reads as one number rather than a row of
 * zeros.
 */
function SessionSummaryRow({
  session,
  totalUnits,
  unitsColor,
}: SessionSummaryRowProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const drinkProfile = useDrinkProfile();

  const counts = countDrinksByType(session);
  const tally = rankDrinkKeys(drinkProfile, session).filter(
    drinkKey => (counts[drinkKey] ?? 0) > 0,
  );
  // The scale runs from pale yellows to deep reds, and a user can pick their
  // own colours, so none can be counted on to show against the screen. The
  // figure sits on a fill of the colour, in whichever ink reads better on it.
  // Both inks are the same in either theme, as the fill is.
  const unitsInk =
    getContrastRatio(theme.textOnBrand, unitsColor) >=
    getContrastRatio(theme.white, unitsColor)
      ? theme.textOnBrand
      : theme.white;

  return (
    <View
      style={[
        styles.flexRow,
        styles.alignItemsCenter,
        styles.ph4,
        styles.pb2,
        styles.gap2,
        styles.borderBottom,
      ]}>
      {/* The margin is for the fill's right edge. */}
      <View style={styles.mr1}>
        <View
          style={[
            styles.sessionSummaryUnitsFill(unitsColor),
            StyleUtils.getDerivedSwatchBorderStyle(unitsColor),
          ]}
          testID="session-total-units-fill"
        />
        <Text
          testID="session-total-units"
          style={styles.sessionSummaryUnits(unitsInk)}>
          {totalUnits}
        </Text>
      </View>
      <Text style={styles.mutedTextLabel}>
        {translate('common.units').toLowerCase()}
      </Text>
      <View
        style={[
          styles.flex1,
          styles.flexRow,
          styles.flexWrap,
          styles.justifyContentEnd,
          styles.gap1,
        ]}>
        {tally.map(drinkKey => {
          const icon = DrinkData.find(drink => drink.key === drinkKey)?.icon;
          const count = counts[drinkKey] ?? 0;
          // Small beer and beer share an icon; the smaller glass tells them
          // apart, as it does in the drink rows.
          const iconSize =
            drinkKey === CONST.DRINKS.KEYS.SMALL_BEER
              ? TALLY_ICON_SIZE_SMALL
              : TALLY_ICON_SIZE;
          return (
            <View
              key={drinkKey}
              accessible
              accessibilityLabel={`${translate(
                findDrinkNameTranslationKey(drinkKey),
              )} ${translate('liveSessionScreen.entryMultiplier', {count})}`}
              testID={`session-tally-${drinkKey}`}
              style={styles.sessionSummaryTally}>
              {!!icon && (
                <Icon
                  src={icon}
                  width={iconSize}
                  height={iconSize}
                  fill={theme.textSupporting}
                />
              )}
              <Text style={styles.sessionSummaryTallyText}>{count}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

SessionSummaryRow.displayName = 'SessionSummaryRow';

export default SessionSummaryRow;
export {countDrinksByType};
export type {SessionSummaryRowProps};
