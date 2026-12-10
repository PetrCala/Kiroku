import React, {useState} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import DrinkData from '@libs/DrinkData';
import {getServingLabelParams} from '@libs/SessionCapture';
import {
  getEntryServing,
  getSessionEntries,
  hasCustomServing,
} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {DrinkingSession} from '@src/types/onyx';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import DrinkSheet from './DrinkSheet';
import SwipeToRemoveRow from './SwipeToRemoveRow';

const ROW_ICON_SIZE = 22;
const ROW_ICON_SIZE_SMALL = 18;
const CHEVRON_SIZE = 16;

type SessionDrinkListProps = {
  /** The session whose drinks to list */
  session: DrinkingSession;

  /** The drink to draw attention to as its row appears: the one just added */
  highlightedEntryId?: SessionEntryId | null;

  /** Called with a drink right after it was removed, to offer the undo */
  onDrinkRemoved?: (entry: SessionEntryWithId) => void;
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
 * Every drink in the session, in the order it happened, newest at the bottom
 * where the buttons that add them are.
 *
 * A row says what the drink was and when. Tapping it opens the one sheet with
 * everything else about that drink (`DrinkSheet`); swiping it left removes it
 * at once. Each drink has its own id, so the row, the sheet and the removal
 * all name the same drink (RFC §4.3, decision 1).
 */
function SessionDrinkList({
  session,
  highlightedEntryId,
  onDrinkRemoved,
}: SessionDrinkListProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  // The sheet keeps the drink it was opened for while it slides away, so it
  // does not empty out mid-animation.
  const [sheet, setSheet] = useState<{
    entryId: SessionEntryId | null;
    isVisible: boolean;
  }>({entryId: null, isVisible: false});

  const entries = getSessionEntries(session);
  const timezone = session.timezone ?? CONST.DEFAULT_TIME_ZONE.selected;
  const sheetEntry = entries.find(entry => entry.id === sheet.entryId);

  const closeSheet = () =>
    setSheet(current => ({...current, isVisible: false}));

  const removeDrink = (entry: SessionEntryWithId) => {
    DS.removeSessionEntry(session.id, entry.id);
    onDrinkRemoved?.(entry);
  };

  return (
    <View style={[styles.w100, styles.pv2]}>
      {entries.length === 0 ? (
        <Text
          testID="session-timeline-empty"
          style={[
            styles.textSupporting,
            styles.textAlignCenter,
            styles.ph5,
            styles.pv5,
          ]}>
          {translate('liveSessionScreen.noDrinksYet')}
        </Text>
      ) : (
        entries.map(entry => {
          const drinkName = translate(findDrinkNameTranslationKey(entry.key));
          const time = DateUtils.getLocalizedTime(entry.ts, timezone);
          const serving = getEntryServing(entry);
          const labelKey = sourceLabelKey(entry.source);
          const icon = DrinkData.find(drink => drink.key === entry.key)?.icon;
          const iconSize =
            entry.key === CONST.DRINKS.KEYS.SMALL_BEER
              ? ROW_ICON_SIZE_SMALL
              : ROW_ICON_SIZE;
          // The serving is shown only when the drink names one of its own:
          // the default is what a reader already assumes.
          const details = [
            serving && hasCustomServing(entry)
              ? translate(
                  'liveSessionScreen.serving',
                  getServingLabelParams(serving),
                )
              : null,
            labelKey ? translate(labelKey) : null,
          ].filter((detail): detail is string => !!detail);

          return (
            <SwipeToRemoveRow
              key={entry.id}
              accessibilityLabel={translate('liveSessionScreen.entryLabel', {
                drink: drinkName,
                time,
              })}
              removeLabel={translate('common.remove')}
              onPress={() => setSheet({entryId: entry.id, isVisible: true})}
              onRemove={() => removeDrink(entry)}
              shouldFlash={entry.id === highlightedEntryId}
              style={styles.sessionDrinkRow}
              testID={`timeline-entry-${entry.id}`}>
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
                    testID={`timeline-details-${entry.id}`}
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
            </SwipeToRemoveRow>
          );
        })
      )}
      <DrinkSheet
        isVisible={sheet.isVisible ? !!sheetEntry : false}
        entry={sheetEntry}
        session={session}
        onClose={closeSheet}
        onRemove={entry => {
          closeSheet();
          removeDrink(entry);
        }}
      />
    </View>
  );
}

SessionDrinkList.displayName = 'SessionDrinkList';

export default SessionDrinkList;
export {sourceLabelKey};
export type {SessionDrinkListProps};
