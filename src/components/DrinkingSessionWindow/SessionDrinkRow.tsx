import React from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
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
import type {TranslationPaths} from '@src/languages/types';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import SwipeToRemoveRow from './SwipeToRemoveRow';

const ROW_ICON_SIZE = 22;
const ROW_ICON_SIZE_SMALL = 18;
const CHEVRON_SIZE = 16;

type SessionDrinkRowProps = {
  /** The drink the row stands for */
  entry: SessionEntryWithId;

  /** The timezone the drink's time is shown in: the session's */
  timezone: SelectedTimezone;

  /** Called when the row is tapped */
  onPress: () => void;

  /**
   * Called once the row has been swiped away. A row without it cannot be
   * swiped: its tap has to lead to somewhere the drink can be removed.
   */
  onRemove?: () => void;

  /** Whether to draw attention to the row as it appears (a drink just added) */
  shouldFlash?: boolean;

  /** Test id of the row */
  testID: string;
};

/**
 * The translation key naming where an entry was logged, or `null` for the
 * ordinary phone case. A drink logged on the watch or from the lock screen is
 * worth pointing out; one logged in the app the user is holding is not.
 */
function sourceLabelKey(
  source: SessionEntryWithId['source'],
): TranslationPaths | null {
  switch (source) {
    case CONST.SESSION.ENTRY_SOURCE.WATCH:
      return 'liveSessionScreen.source.watch';
    case CONST.SESSION.ENTRY_SOURCE.LIVE_ACTIVITY:
      return 'liveSessionScreen.source.liveActivity';
    case CONST.SESSION.ENTRY_SOURCE.WEB:
      return 'liveSessionScreen.source.web';
    case CONST.SESSION.ENTRY_SOURCE.PHONE:
      // The unremarkable case: the user logged it in the app they are holding.
      return null;
    default:
      return null;
  }
}

/**
 * One drink of a session as a row: when it was, what it was, and a way into
 * the sheet with everything else about it.
 *
 * The same row is used wherever the session's drinks are listed. With
 * `onRemove` it can also be swiped away at once; without it, a tap is the only
 * thing it does.
 */
function SessionDrinkRow({
  entry,
  timezone,
  onPress,
  onRemove,
  shouldFlash = false,
  testID,
}: SessionDrinkRowProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  const drinkName = translate(findDrinkNameTranslationKey(entry.key));
  const time = DateUtils.getLocalizedTime(entry.ts, timezone);
  const serving = getEntryServing(entry);
  const labelKey = sourceLabelKey(entry.source);
  const icon = DrinkData.find(drink => drink.key === entry.key)?.icon;
  const iconSize =
    entry.key === CONST.DRINKS.KEYS.SMALL_BEER
      ? ROW_ICON_SIZE_SMALL
      : ROW_ICON_SIZE;
  // The serving is shown only when the drink names one of its own: the
  // default is what a reader already assumes.
  const details = [
    serving && hasCustomServing(entry)
      ? translate('liveSessionScreen.serving', getServingLabelParams(serving))
      : null,
    labelKey ? translate(labelKey) : null,
  ].filter((detail): detail is string => !!detail);
  const accessibilityLabel = translate('liveSessionScreen.entryLabel', {
    drink: drinkName,
    time,
  });

  const content = (
    <>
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
          {drinkName}
          {entry.count > 1
            ? ` ${translate('liveSessionScreen.entryMultiplier', {
                count: entry.count,
              })}`
            : ''}
        </Text>
        {details.length > 0 && (
          <Text
            testID={`details-${testID}`}
            style={styles.sessionDrinkRowDetail}
            numberOfLines={1}>
            {details.join(' · ')}
          </Text>
        )}
      </View>
      <Icon
        src={KirokuIcons.ArrowRight}
        fill={theme.icon}
        width={CHEVRON_SIZE}
        height={CHEVRON_SIZE}
      />
    </>
  );

  if (!onRemove) {
    return (
      <PressableWithFeedback
        accessibilityLabel={accessibilityLabel}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={onPress}
        style={styles.sessionDrinkRow}
        testID={testID}>
        {content}
      </PressableWithFeedback>
    );
  }

  return (
    <SwipeToRemoveRow
      accessibilityLabel={accessibilityLabel}
      removeLabel={translate('common.remove')}
      onPress={onPress}
      onRemove={onRemove}
      shouldFlash={shouldFlash}
      style={styles.sessionDrinkRow}
      testID={testID}>
      {content}
    </SwipeToRemoveRow>
  );
}

SessionDrinkRow.displayName = 'SessionDrinkRow';

export default SessionDrinkRow;
export {sourceLabelKey};
export type {SessionDrinkRowProps};
