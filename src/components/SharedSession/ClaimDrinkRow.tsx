import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import {PressableWithFeedback} from '@components/Pressable';
import SelectCircle from '@components/SelectCircle';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import DrinkData from '@libs/DrinkData';
import {getServingLabelParams} from '@libs/SessionCapture';
import {getEntryServing, hasCustomServing} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {SelectedTimezone} from '@src/types/onyx/UserData';

const ICON_SIZE = 22;
const ICON_SIZE_SMALL = 18;

type ClaimDrinkRowProps = {
  /** The drink nobody has claimed, or nobody had until just now */
  entry: SessionEntryWithId;

  /** The timezone its time is shown in: the session's */
  timezone: SelectedTimezone;

  /** Whether the user has ticked it */
  isSelected: boolean;

  /** Who logged it, when it wasn't the user */
  loggedBy?: string;

  /** Who has claimed it since the user ticked it. It can't be ticked then. */
  claimedBy?: string;

  /** Tick it, or take the tick off */
  onToggle: () => void;
};

/**
 * One unclaimed drink to tick: the row of the session's drinks, with who
 * logged it in place of whose it is, and a circle in place of the way in.
 */
function ClaimDrinkRow({
  entry,
  timezone,
  isSelected,
  loggedBy,
  claimedBy,
  onToggle,
}: ClaimDrinkRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  const isTaken = !!claimedBy;
  const drinkName = translate(findDrinkNameTranslationKey(entry.key));
  const name =
    entry.count > 1
      ? `${drinkName} ${translate('liveSessionScreen.entryMultiplier', {
          count: entry.count,
        })}`
      : drinkName;
  const time = DateUtils.getLocalizedTime(entry.ts, timezone);
  const serving = getEntryServing(entry);
  const icon = DrinkData.find(drink => drink.key === entry.key)?.icon;
  const iconSize =
    entry.key === CONST.DRINKS.KEYS.SMALL_BEER ? ICON_SIZE_SMALL : ICON_SIZE;
  const detail = claimedBy
    ? translate('sharedSessionOps.rejected.alreadyClaimed', {
        displayName: claimedBy,
      })
    : [
        loggedBy
          ? translate('sharedSessionTable.loggedBy', {displayName: loggedBy})
          : null,
        serving && hasCustomServing(entry)
          ? translate(
              'liveSessionScreen.serving',
              getServingLabelParams(serving),
            )
          : null,
      ]
        .filter(Boolean)
        .join(' · ');
  const label = [
    translate('liveSessionScreen.entryLabel', {drink: name, time}),
    detail,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <PressableWithFeedback
      accessibilityLabel={label}
      accessibilityRole={CONST.ROLE.CHECKBOX}
      accessibilityState={{checked: isSelected && !isTaken, disabled: isTaken}}
      disabled={isTaken}
      onPress={onToggle}
      style={[styles.sessionDrinkRow, styles.pr5]}
      testID={`claim-drink-${entry.id}`}>
      <View
        style={[
          styles.flex1,
          styles.flexRow,
          styles.alignItemsCenter,
          styles.gap3,
          isTaken && styles.opacitySemiTransparent,
        ]}>
        <Text style={styles.sessionDrinkRowTime}>{time}</Text>
        <View style={styles.sessionDrinkRowIcon}>
          {!!icon && (
            <Icon
              fill={theme.text}
              src={icon}
              height={iconSize}
              width={iconSize}
            />
          )}
        </View>
        <View style={styles.flex1}>
          <Text style={styles.sessionDrinkRowName} numberOfLines={1}>
            {name}
          </Text>
          {detail ? (
            <Text
              style={styles.sessionDrinkRowDetail}
              numberOfLines={1}
              testID={`claim-drink-detail-${entry.id}`}>
              {detail}
            </Text>
          ) : null}
        </View>
      </View>
      {isTaken ? null : <SelectCircle isChecked={isSelected} />}
    </PressableWithFeedback>
  );
}

ClaimDrinkRow.displayName = 'ClaimDrinkRow';

export default ClaimDrinkRow;
export type {ClaimDrinkRowProps};
