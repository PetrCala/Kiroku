import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import {convertUnitsToColors, sumSessionDrinksOfType} from '@libs/DataHandling';
import DrinkData from '@libs/DrinkData';
import {rankDrinkKeys} from '@libs/DrinkRanking';
import {resolvePalette} from '@libs/SessionColorPalettes';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import {getSessionDisplayName} from '@libs/SessionName';
import CONST from '@src/CONST';
import useDayStartHour from '@hooks/useDayStartHour';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useStyleUtils from '@hooks/useStyleUtils';
import Text from '@components/Text';
import type DrinkingSessionOverviewProps from './types';

/**
 * A session in a list of another person's days, or of the sessions behind a
 * statistic. It opens nothing.
 */
function DrinkingSessionOverview({
  session,
  preferences: preferencesProp,
  drinkProfile,
}: DrinkingSessionOverviewProps) {
  const ownPreferences = useCurrentUserPreferences();
  const preferences = preferencesProp ?? ownPreferences;
  const {translate} = useLocalize();
  const theme = useTheme();
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  // The owner's: these are a friend's sessions as well.
  const dayStartHour = useDayStartHour(preferences);
  // The row is under its day.
  const timeString = DSUtils.getLocalizedSessionStart(session, dayStartHour);
  const shouldDisplayTime = session.type === CONST.SESSION.TYPES.LIVE;

  // Calculate the session color
  const totalUnits = DSUtils.calculateTotalUnits(
    session,
    preferences?.drinks_to_units,
    true,
  );
  let sessionColor = convertUnitsToColors(
    totalUnits,
    preferences?.units_to_colors,
    preferences?.session_color_palette,
  );
  if (session.blackout === true) {
    sessionColor = resolvePalette(preferences?.session_color_palette).black;
  }

  const sessionName = getSessionDisplayName(session, dayStartHour);

  // Per-drink-type counts (non-zero only), shown as a compact icon + count row
  // so the tile surfaces what the session actually contained at a glance. The
  // types run in the viewer's own order for a session starting at this hour,
  // the same order the live card's quick-add row and the detail page use.
  const rankedKeys = rankDrinkKeys(drinkProfile, session);
  const drinkBreakdown = DrinkData.map(({key, icon}) => ({
    key,
    icon,
    count: sumSessionDrinksOfType(session, key),
  }))
    .filter(({count}) => count > 0)
    .sort((a, b) => rankedKeys.indexOf(a.key) - rankedKeys.indexOf(b.key));

  return (
    <View
      style={[
        styles.sessionRow,
        StyleUtils.getColorAccentRowStyle(sessionColor),
        styles.mh1,
        styles.mb2,
      ]}>
      <View
        style={[
          styles.flexRow,
          styles.alignItemsCenter,
          styles.justifyContentBetween,
          styles.flex1,
        ]}>
        {/* Left: name, units + (live) time */}
        <View style={[styles.flexColumn, styles.flexShrink1]}>
          <Text
            style={[styles.textNormal, styles.textStrong]}
            numberOfLines={1}>
            {sessionName}
          </Text>
          <Text style={[styles.textMicroSupporting, styles.mt1]}>
            {translate('common.units')}: {totalUnits}
            {shouldDisplayTime ? ` · ${timeString}` : ''}
          </Text>
        </View>
        {/* Right: per-drink-type breakdown as compact icon-over-count columns */}
        {drinkBreakdown.length > 0 && (
          <View
            style={[styles.flexRow, styles.alignItemsCenter, styles.flexWrap]}>
            {drinkBreakdown.map(({key, icon, count}) => (
              <View key={key} style={[styles.alignItemsCenter, styles.ml3]}>
                <Icon
                  src={icon}
                  fill={theme.textSupporting}
                  width={18}
                  height={18}
                />
                <Text style={[styles.textMicroSupporting, styles.mt1]}>
                  {count}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

export default DrinkingSessionOverview;
