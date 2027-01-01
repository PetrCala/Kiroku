import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import Text from '@components/Text';
import useDrinkProfile from '@hooks/useDrinkProfile';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {
  findDrinkNameTranslationKey,
  UNITS_SCALE_COLORS,
} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import {rankDrinkKeys} from '@libs/DrinkRanking';
import {getVisibleSwatchEdge} from '@libs/SessionColorPalettes';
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

  /** The step of the scale at this many units (`getUnitsScaleStep`) */
  unitsStep: number;

  /** What the right side holds instead of the drinks by type, for a screen that
   *  counts them elsewhere. `null` leaves it empty. */
  accessory?: ReactNode;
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
 *
 * The units scale runs along the bottom, filled up to the step the session is
 * on, in that step's colour. The colours go from pale yellows to deep reds and
 * a user can pick their own, so none can be counted on to show against the
 * screen: the figure stays in the text colour and the line carries the scale.
 */
function SessionSummaryRow({
  session,
  totalUnits,
  unitsColor,
  unitsStep,
  accessory,
}: SessionSummaryRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const drinkProfile = useDrinkProfile();

  const counts = countDrinksByType(session);
  const tally =
    accessory === undefined
      ? rankDrinkKeys(drinkProfile, session).filter(
          drinkKey => (counts[drinkKey] ?? 0) > 0,
        )
      : [];
  const unitsEdge = getVisibleSwatchEdge(unitsColor, theme.appBG, theme.text);

  return (
    <View>
      <View
        style={[
          styles.flexRow,
          styles.alignItemsCenter,
          styles.ph4,
          styles.gap2,
        ]}>
        <Text testID="session-total-units" style={styles.sessionSummaryUnits}>
          {totalUnits}
        </Text>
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
          {accessory}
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
      <View style={styles.sessionUnitsScale} testID="session-units-scale">
        {UNITS_SCALE_COLORS.map((name, step) => (
          <View
            key={name}
            testID={`session-units-scale-${step}`}
            style={[
              styles.sessionUnitsScaleSegment,
              step <= unitsStep &&
                styles.sessionUnitsScaleSegmentFilled(unitsColor, unitsEdge),
            ]}
          />
        ))}
      </View>
    </View>
  );
}

SessionSummaryRow.displayName = 'SessionSummaryRow';

export default SessionSummaryRow;
export {countDrinksByType};
export type {SessionSummaryRowProps};
