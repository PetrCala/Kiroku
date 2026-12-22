import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Modal from '@components/Modal';
import {PressableWithFeedback} from '@components/Pressable';
import ScrollView from '@components/ScrollView';
import Text from '@components/Text';
import TimeOfDayInput from '@components/TimeOfDayInput';
import useLocalize from '@hooks/useLocalize';
import useRoundVariants from '@hooks/useRoundVariants';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import DrinkData from '@libs/DrinkData';
import {
  getMinutesBeforeLogged,
  getServingChoices,
  getServingLabelParams,
  getTimeBeforeLogged,
} from '@libs/SessionCapture';
import {getEntryServing, isSameServing} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {isLoggedByOther} from '@libs/SessionRounds';
import type {SessionRound} from '@libs/SessionRounds';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import GiveToTableButton from './GiveToTableButton';
import RoundSection, {LoggedByLine} from './RoundSection';

const TITLE_ICON_SIZE = 22;
/** The sheet never covers more of the screen than this share of its height. */
const MAX_HEIGHT_RATIO = 0.88;
const MINUTES_PER_HOUR = 60;
/** How many drinks one row may stand for, offered as choices. */
const COUNT_CHOICES = [1, 2, 3, 4, 5, 6];

type DrinkSheetProps = {
  /** Whether the sheet is open */
  isVisible: boolean;

  /** The drink the sheet is about. It reads the live entry, so a change made
   *  here shows in the sheet the moment it lands. Of a round it is the user's
   *  own drinks, of which there may be none, or more than one to pick from. */
  entries: SessionEntryWithId[];

  /** The round the sheet was opened for, when it was a round */
  round?: SessionRound;

  /** The session the drink belongs to */
  session: DrinkingSession;

  /** The whole shared session, when the session is shared */
  sharedSession?: SharedSession;

  /** The signed-in user */
  userID?: UserID;

  /** Close the sheet */
  onClose: () => void;

  /** Remove the drink. The caller closes the sheet and offers the undo. */
  onRemove: (entry: SessionEntryWithId) => void;

  /** Remove the whole round, for everyone. The caller does the same. */
  onRemoveRound?: (round: SessionRound) => void;

  /**
   * Leave the drink in the session as nobody's: it isn't the user's
   * (`drinkDeclined`), or it was for someone who isn't here yet
   * (`drinkGiven`). The caller closes the sheet and offers the undo.
   */
  onHandOn?: (
    entry: SessionEntryWithId,
    kind: 'drinkDeclined' | 'drinkGiven',
  ) => void;
};

/**
 * Everything about one logged drink, in one place: which serving it was, when
 * it happened, how many it stands for, and the button that removes it.
 *
 * This is where the detail goes that logging never asks for. A choice applies
 * as it is tapped (each one is an absolute `edit_entry`, safe to replay and to
 * coalesce, RFC §5.1), so there is nothing to save and "Done" only closes.
 *
 * "When" depends on the session. While it runs, a drink is moved back from the
 * moment it was logged, in the same steps a retro-add offers. In a session
 * entered after the fact that moment is days later and says nothing, so the
 * time of day is typed instead. A typed time is held until the sheet closes:
 * "2" on the way to "21" is not a time anyone meant to save.
 *
 * Opened for a round, the sheet first says who logged it and who it was for;
 * the rest is the user's own drink in it. With more than one there (they claimed
 * another), a row of chips picks the one the rest is about. A drink someone else logged for them
 * has "Not mine" where "Remove drink" is: it leaves their drinks and stays in
 * the session for whoever had it.
 */
function DrinkSheet({
  isVisible,
  entries,
  round,
  session,
  sharedSession,
  userID,
  onClose,
  onRemove,
  onRemoveRound,
  onHandOn,
}: DrinkSheetProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const {absentDrinks} = useRoundVariants();
  // The time typed for one drink, until the sheet closes.
  const [typedTime, setTypedTime] = useState<{
    entryId: string;
    ts: number;
  } | null>(null);
  // Which of the user's drinks in a round the sheet is about.
  const [pickedEntryId, setPickedEntryId] = useState<string | null>(null);
  const entry = entries.find(({id}) => id === pickedEntryId) ?? entries.at(0);
  const hasSeveral = entries.length > 1;

  const timezone = session.timezone ?? CONST.DEFAULT_TIME_ZONE.selected;
  const isLive = !!session.ongoing;
  const draftTs =
    entry && typedTime?.entryId === entry.id ? typedTime.ts : undefined;

  const saveTypedTime = () => {
    if (entry && draftTs !== undefined && draftTs !== entry.ts) {
      DS.editSessionEntry(session.id, entry.id, {ts: draftTs});
    }
    setTypedTime(null);
  };

  const close = () => {
    saveTypedTime();
    setPickedEntryId(null);
    onClose();
  };

  // What the title names: the user's own drink, or the round without them.
  const titleDrink = entry ?? round?.drink;
  const isDeclinable =
    isLive && !!entry && isLoggedByOther(entry, sharedSession, userID);

  const renderTitle = (drink: SessionEntryWithId) => {
    const icon = DrinkData.find(item => item.key === drink.key)?.icon;
    return (
      <View
        style={[
          styles.flexRow,
          styles.alignItemsCenter,
          styles.gap2,
          styles.ph4,
        ]}>
        {!!icon && (
          <Icon
            src={icon}
            width={TITLE_ICON_SIZE}
            height={TITLE_ICON_SIZE}
            fill={theme.text}
          />
        )}
        <Text style={[styles.textHeadline, styles.flexShrink1]}>
          {translate(findDrinkNameTranslationKey(drink.key))}
        </Text>
        <Text style={[styles.mutedTextLabel, styles.flex1]}>
          {DateUtils.getLocalizedTime(draftTs ?? drink.ts, timezone)}
        </Text>
        <PressableWithFeedback
          accessibilityLabel={translate('common.close')}
          accessibilityRole={CONST.ROLE.BUTTON}
          onPress={close}
          style={styles.p2}>
          <Icon src={KirokuIcons.Close} fill={theme.icon} />
        </PressableWithFeedback>
      </View>
    );
  };

  const renderDrinkPicker = () => (
    <>
      <Text style={styles.captureSheetLabel}>
        {translate('sharedSessionTable.yourDrinks')}
      </Text>
      <View style={styles.captureChipRow} testID="drink-sheet-picker">
        {entries.map((drink, index) => {
          const isSelected = drink.id === entry?.id;
          const serving = getEntryServing(drink);
          const name = translate('sharedSessionTable.drinkNumber', {
            count: index + 1,
          });
          const detail = [
            translate('liveSessionScreen.entryMultiplier', {
              count: drink.count,
            }),
            serving
              ? translate(
                  'liveSessionScreen.servingVolume',
                  getServingLabelParams(serving),
                )
              : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <PressableWithFeedback
              key={drink.id}
              accessibilityLabel={`${name}, ${detail}`}
              accessibilityRole={CONST.ROLE.BUTTON}
              accessibilityState={{selected: isSelected}}
              onPress={() => {
                saveTypedTime();
                setPickedEntryId(drink.id);
              }}
              wrapperStyle={styles.captureChipWrapper}
              style={[
                styles.captureChip,
                isSelected && styles.captureChipSelected,
              ]}
              testID={`drink-sheet-pick-${index}`}>
              <Text
                style={[
                  styles.captureChipText,
                  isSelected && styles.captureChipTextSelected,
                ]}
                numberOfLines={1}>
                {name}
              </Text>
              <Text
                style={[
                  styles.captureChipDetail,
                  isSelected && styles.captureChipTextSelected,
                ]}
                numberOfLines={1}>
                {detail}
              </Text>
            </PressableWithFeedback>
          );
        })}
      </View>
    </>
  );

  const renderDrinkDetails = (drink: SessionEntryWithId) => {
    const currentServing = getEntryServing(drink);
    const minutesBeforeLogged = getMinutesBeforeLogged(drink);
    const countChoices = COUNT_CHOICES.includes(drink.count)
      ? COUNT_CHOICES
      : [...COUNT_CHOICES, drink.count];

    const offsetLabel = (minutes: number) => {
      if (minutes === 0) {
        return translate('liveSessionScreen.asLogged');
      }
      return minutes % MINUTES_PER_HOUR === 0
        ? translate('liveSessionScreen.hoursEarlier', {
            hours: minutes / MINUTES_PER_HOUR,
          })
        : translate('liveSessionScreen.minutesEarlier', {minutes});
    };

    return (
      <>
        <Text style={styles.captureSheetLabel}>
          {translate('liveSessionScreen.servingLabel')}
        </Text>
        <View style={styles.captureChipRow}>
          {getServingChoices(drink).map((serving, index) => {
            const isSelected =
              !!currentServing && isSameServing(serving, currentServing);
            const params = getServingLabelParams(serving);
            return (
              <PressableWithFeedback
                key={`${serving.ml}-${serving.abv}`}
                accessibilityLabel={translate(
                  'liveSessionScreen.serving',
                  params,
                )}
                accessibilityRole={CONST.ROLE.BUTTON}
                accessibilityState={{selected: isSelected}}
                onPress={() => {
                  if (isSelected) {
                    return;
                  }
                  DS.editSessionEntry(session.id, drink.id, {
                    volume_ml: serving.ml,
                    abv: serving.abv,
                  });
                }}
                wrapperStyle={styles.captureChipWrapper}
                style={[
                  styles.captureChip,
                  isSelected && styles.captureChipSelected,
                ]}
                testID={`drink-sheet-serving-${index}`}>
                <Text
                  style={[
                    styles.captureChipText,
                    isSelected && styles.captureChipTextSelected,
                  ]}
                  numberOfLines={1}>
                  {translate('liveSessionScreen.servingVolume', params)}
                </Text>
                <Text
                  style={[
                    styles.captureChipDetail,
                    isSelected && styles.captureChipTextSelected,
                  ]}
                  numberOfLines={1}>
                  {translate('liveSessionScreen.servingStrength', params)}
                </Text>
              </PressableWithFeedback>
            );
          })}
        </View>
        <Text style={styles.captureSheetLabel}>
          {translate('liveSessionScreen.whenLabel')}
        </Text>
        {isLive ? (
          <View style={styles.captureChipRow}>
            {CONST.SESSION.RETRO_ADD_OFFSETS_MINUTES.map((minutes, index) => {
              const isSelected = minutes === minutesBeforeLogged;
              return (
                <PressableWithFeedback
                  key={minutes}
                  accessibilityLabel={offsetLabel(minutes)}
                  accessibilityRole={CONST.ROLE.BUTTON}
                  accessibilityState={{selected: isSelected}}
                  onPress={() => {
                    if (isSelected) {
                      return;
                    }
                    DS.editSessionEntry(session.id, drink.id, {
                      ts: getTimeBeforeLogged(drink, minutes),
                    });
                  }}
                  wrapperStyle={styles.captureChipWrapper}
                  style={[
                    styles.captureChip,
                    isSelected && styles.captureChipSelected,
                  ]}
                  testID={`drink-sheet-when-${index}`}>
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
            })}
          </View>
        ) : (
          <TimeOfDayInput
            value={draftTs ?? drink.ts}
            timezone={timezone}
            onChange={ts => setTypedTime({entryId: drink.id, ts})}
            testIDPrefix="drink-sheet-time"
          />
        )}
        <Text style={styles.captureSheetLabel}>
          {translate('liveSessionScreen.countLabel')}
        </Text>
        <View style={styles.captureChipRow}>
          {countChoices.map(count => {
            const isSelected = count === drink.count;
            return (
              <PressableWithFeedback
                key={count}
                accessibilityLabel={String(count)}
                accessibilityRole={CONST.ROLE.BUTTON}
                accessibilityState={{selected: isSelected}}
                onPress={() => {
                  if (isSelected) {
                    return;
                  }
                  DS.editSessionEntry(session.id, drink.id, {count});
                }}
                wrapperStyle={styles.captureChipWrapper}
                style={[
                  styles.captureChip,
                  isSelected && styles.captureChipSelected,
                ]}
                testID={`drink-sheet-count-${count}`}>
                <Text
                  style={[
                    styles.captureChipText,
                    isSelected && styles.captureChipTextSelected,
                  ]}>
                  {count}
                </Text>
              </PressableWithFeedback>
            );
          })}
        </View>
      </>
    );
  };

  const renderActions = () => {
    if (!entry) {
      return (
        <Button
          large
          success
          style={styles.mt4}
          text={translate('common.done')}
          onPress={close}
          testID="drink-sheet-done"
        />
      );
    }
    return (
      <View style={[styles.flexRow, styles.gap2, styles.mt4]}>
        {isDeclinable ? (
          <Button
            large
            style={styles.flex1}
            text={translate('sharedSessionTable.notMine')}
            onPress={() => {
              setTypedTime(null);
              onHandOn?.(entry, 'drinkDeclined');
            }}
            testID="drink-sheet-decline"
          />
        ) : (
          <Button
            large
            style={styles.flex1}
            text={translate(
              round && !hasSeveral
                ? 'sharedSessionTable.removeMyDrink'
                : 'liveSessionScreen.removeDrink',
            )}
            textStyles={styles.textDanger}
            onPress={() => {
              setTypedTime(null);
              onRemove(entry);
            }}
            testID="drink-sheet-remove"
          />
        )}
        <Button
          large
          success
          style={styles.flex1}
          text={translate('common.done')}
          onPress={close}
          testID="drink-sheet-done"
        />
      </View>
    );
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
          StyleUtils.getMaximumHeight(windowHeight * MAX_HEIGHT_RATIO),
        ]}
        testID="drink-sheet">
        {!!titleDrink && renderTitle(titleDrink)}
        <ScrollView contentContainerStyle={styles.ph4}>
          {!!round && (
            <RoundSection
              round={round}
              sharedSession={sharedSession}
              userID={userID}
              onRemove={isLive ? onRemoveRound : undefined}
            />
          )}
          {!round && !!isDeclinable && (
            <LoggedByLine entry={entry} sharedSession={sharedSession} />
          )}
          {!!hasSeveral && renderDrinkPicker()}
          {!!entry && renderDrinkDetails(entry)}
          {!!entry && !!isLive && absentDrinks === 'give' && (
            <GiveToTableButton
              entry={entry}
              sharedSession={sharedSession}
              userID={userID}
              onPress={() => {
                setTypedTime(null);
                onHandOn?.(entry, 'drinkGiven');
              }}
            />
          )}
          {renderActions()}
        </ScrollView>
      </View>
    </Modal>
  );
}

DrinkSheet.displayName = 'DrinkSheet';

export default DrinkSheet;
export type {DrinkSheetProps};
