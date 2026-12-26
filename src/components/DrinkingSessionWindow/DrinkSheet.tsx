import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import Modal from '@components/Modal';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import TimeOfDayInput from '@components/TimeOfDayInput';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import type {RoundProfiles} from '@hooks/useRoundProfiles';
import useSafeAreaInsets from '@hooks/useSafeAreaInsets';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import {findDrinkNameTranslationKey} from '@libs/DataHandling';
import DateUtils from '@libs/DateUtils';
import DrinkData from '@libs/DrinkData';
import {getSessionDay, getSessionTimezone} from '@libs/DrinkingSessionUtils';
import {
  getMinutesBeforeLogged,
  getServingLabelParams,
  getTimeBeforeLogged,
} from '@libs/SessionCapture';
import {getEntryServing} from '@libs/SessionEntries';
import type {DrinkServing, SessionEntryWithId} from '@libs/SessionEntries';
import {getMemberName, isLoggedByOther} from '@libs/SessionRounds';
import type {SessionRound} from '@libs/SessionRounds';
import {
  canClaimSharedEntry,
  canDeleteSharedEntry,
  canEditSharedEntry,
} from '@libs/SharedSessionRights';
import {getTimeLabel, placeDrinkTime} from '@libs/TimeOfDayUtils';
import {isOwnPouredRound} from '@libs/JoinedSessionUtils';
import * as DS from '@userActions/DrinkingSession';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionEntryTarget} from '@src/types/onyx/SessionEntries';
import DrinkServingEditor, {
  getServingEditorMaxHeight,
} from './DrinkServingEditor';
import DrinkServingRow from './DrinkServingRow';
import DrinkSheetBody from './DrinkSheetBody';
import GiveToTableButton from './GiveToTableButton';
import JoinedRoundSection from './JoinedRoundSection';
import RoundSection, {LoggedByLine} from './RoundSection';
import useServingDraft from './useServingDraft';

const TITLE_ICON_SIZE = 22;
/** The sheet covers no more of the screen than this share of its height, but
 *  for the serving editor. */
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

  /** Take a drink nobody has claimed yet. The caller closes the sheet. */
  onClaim?: (entry: SessionEntryWithId) => void;

  /** The people behind the rounds of a joined session */
  roundProfiles?: RoundProfiles;

  /** Take the round the drink is of back from everybody it reached, in a
   *  joined session. The caller closes the sheet and offers the undo. */
  onRemoveJoinedRound?: (entry: SessionEntryWithId) => void;
};

/**
 * Everything about one logged drink, in one place: which serving it was, when
 * it happened, how many it stands for, and the button that removes it.
 *
 * This is where the detail goes that logging never asks for. A choice applies
 * as it is tapped (each one is an absolute `edit_entry`, safe to replay and to
 * coalesce, RFC §5.1), so there is nothing to save and "Done" only closes.
 *
 * A serving that is none of the presets is the exception. It takes more than
 * one tap, so it has an editor in place of the rest of the sheet, with Cancel
 * and Save (`DrinkServingEditor`). Back and Escape leave that a level at a
 * time; the close button and a tap outside close the sheet, and the change
 * that wasn't saved is gone.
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
 *
 * While a shared session runs, the sheet is also for drinks that aren't the
 * user's, as far as they have a say (RFC §5.2): one they logged for someone else
 * they can change and remove, the host can remove any, and one nobody has
 * claimed anyone can take. In a round, tapping a person picks theirs.
 *
 * In a joined session every drink is the user's own. One of a round says so
 * (`JoinedRoundSection`), and one from somebody else is "Not mine" here too,
 * where that takes it out of the session.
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
  onClaim,
  roundProfiles,
  onRemoveJoinedRound,
}: DrinkSheetProps) {
  const styles = useThemeStyles();
  const dayStartHour = useOwnDayStartHour();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate, preferredLocale} = useLocalize();
  const {windowHeight} = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The time typed for one drink, until the sheet closes.
  const [typedTime, setTypedTime] = useState<{
    entryId: string;
    ts: number;
  } | null>(null);
  // Which of the user's drinks in a round the sheet is about.
  const [pickedEntryId, setPickedEntryId] = useState<string | null>(null);
  // Whose drink in the round it is about, once the user has tapped someone.
  const [pickedPerson, setPickedPerson] = useState<{
    roundId: string;
    target: SessionEntryTarget;
  } | null>(null);

  const timezone = getSessionTimezone(session);
  const isLive = !!session.ongoing;
  const pickedTarget =
    isLive && !!round && pickedPerson?.roundId === round.id
      ? pickedPerson.target
      : undefined;
  // Once the picked person has no drink there any more, the sheet is about
  // none, and not about another one under the same buttons.
  const drinks =
    round && pickedTarget !== undefined
      ? round.entries.filter(({target_uid: target}) => target === pickedTarget)
      : entries;
  const entry = drinks.find(({id}) => id === pickedEntryId) ?? drinks.at(0);
  const hasSeveral = drinks.length > 1;
  const isOwn = !sharedSession || !entry || entry.target_uid === userID;
  const canEdit =
    isOwn || (isLive && canEditSharedEntry(sharedSession, entry, userID));
  const canRemove =
    isOwn || (isLive && canDeleteSharedEntry(sharedSession, entry, userID));
  const canClaim = isLive && canClaimSharedEntry(sharedSession, entry, userID);
  // A drink the user may no longer change takes the draft with it.
  const servingDraft = useServingDraft(canEdit ? entry : undefined, isVisible);
  const editorMaxHeight = getServingEditorMaxHeight(windowHeight, insets);
  const draftTs =
    entry && typedTime?.entryId === entry.id ? typedTime.ts : undefined;

  const editDrink = (
    drink: SessionEntryWithId,
    fields: Pick<
      SharedSessionOps.SharedEntryFields,
      'ts' | 'volume_ml' | 'abv' | 'count'
    >,
  ) => {
    // The user's own drinks have a copy that is a tap ahead of the shared one.
    if (isOwn) {
      DS.editSessionEntry(session.id, drink.id, fields);
    } else if (session.id) {
      SharedSessionOps.editSharedEntry(session.id, drink.id, fields);
    }
  };

  const saveTypedTime = () => {
    if (entry && draftTs !== undefined && draftTs !== entry.ts) {
      editDrink(entry, {ts: draftTs});
    }
    setTypedTime(null);
  };

  const close = () => {
    saveTypedTime();
    onClose();
  };

  // Back on Android and Escape on web. A tap outside always closes.
  const stepOut = () => {
    if (!servingDraft.stepOut()) {
      close();
    }
  };

  const changeServing = (drink: SessionEntryWithId, serving: DrinkServing) =>
    editDrink(drink, {volume_ml: serving.ml, abv: serving.abv});

  // What the title names: the user's own drink, or the round without them.
  const titleDrink = entry ?? round?.drink;
  const isDeclinable =
    isLive && !!entry && isLoggedByOther(entry, sharedSession, userID);

  // In the user's own session, joined with others'.
  const isPoured = !!roundProfiles && !!entry?.poured_by;
  const isOwnRound = !!roundProfiles && isOwnPouredRound(entry);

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

  const getPickerLabel = () => {
    if (isOwn || !entry) {
      return translate('sharedSessionTable.yourDrinks');
    }
    return entry.target_uid === CONST.SHARED_SESSION.UNCLAIMED_TARGET
      ? translate('sharedSessionOps.claimTitle')
      : translate('sharedSessionClaims.personDrinks', {
          displayName:
            getMemberName(sharedSession, entry.target_uid) ??
            translate('sharedSessionLive.drinkOwner.someone'),
        });
  };

  const renderDrinkPicker = () => (
    <>
      <Text style={styles.captureSheetLabel}>{getPickerLabel()}</Text>
      <View style={styles.captureChipRow} testID="drink-sheet-picker">
        {drinks.map((drink, index) => {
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
        <DrinkServingRow
          drink={drink}
          onPick={serving => changeServing(drink, serving)}
          onCustomPress={() => {
            setPickedEntryId(drink.id);
            servingDraft.open(drink);
          }}
        />
        <Text style={styles.captureSheetLabel}>
          {getTimeLabel(
            translate('liveSessionScreen.whenLabel'),
            draftTs ?? drink.ts,
            timezone,
            getSessionDay(session, dayStartHour),
            {translate, preferredLocale},
          )}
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
                    editDrink(drink, {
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
            placeTime={time =>
              placeDrinkTime(time, drink.ts, session, timezone)
            }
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
                  editDrink(drink, {count});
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

  const getRemoveLabel = (): TranslationPaths => {
    if (isPoured) {
      return 'sharedSessionTable.notMine';
    }
    return isOwnRound || (round && isOwn && !hasSeveral)
      ? 'sharedSessionTable.removeMyDrink'
      : 'liveSessionScreen.removeDrink';
  };

  const renderActions = () => {
    if (!entry || !canRemove) {
      return (
        <Button
          large
          success={!canClaim}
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
            text={translate(getRemoveLabel())}
            textStyles={isPoured ? undefined : styles.textDanger}
            onPress={() => {
              setTypedTime(null);
              onRemove(entry);
            }}
            testID="drink-sheet-remove"
          />
        )}
        <Button
          large
          success={!canClaim}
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
      onClose={stepOut}
      onBackdropPress={close}
      // Not before: the sheet would go over to another drink on its way out.
      onModalHide={() => {
        setPickedEntryId(null);
        setPickedPerson(null);
      }}
      type={CONST.MODAL.MODAL_TYPE.BOTTOM_DOCKED}
      shouldUseGlassBackground>
      <View
        style={[
          styles.pt3,
          styles.pb5,
          StyleUtils.getMaximumHeight(
            servingDraft.editor
              ? editorMaxHeight
              : windowHeight * MAX_HEIGHT_RATIO,
          ),
        ]}
        testID="drink-sheet">
        {!!titleDrink && renderTitle(titleDrink)}
        <DrinkSheetBody
          editor={
            entry && servingDraft.editor ? (
              <DrinkServingEditor
                drink={entry}
                session={session}
                editor={servingDraft.editor}
                maxSheetHeight={editorMaxHeight}
                onSave={serving => changeServing(entry, serving)}
              />
            ) : null
          }>
          {!!round && (
            <RoundSection
              round={round}
              sharedSession={sharedSession}
              userID={userID}
              onRemove={isLive ? onRemoveRound : undefined}
              selectedTarget={
                pickedTarget ?? (entries.length > 0 ? userID : undefined)
              }
              onPick={
                isLive
                  ? target => {
                      setPickedEntryId(null);
                      setPickedPerson({roundId: round.id, target});
                    }
                  : undefined
              }
            />
          )}
          {!round && !!entry && !!(isDeclinable || !isOwn) && (
            <LoggedByLine
              entry={entry}
              sharedSession={sharedSession}
              userID={userID}
            />
          )}
          {!!entry && !!roundProfiles && (
            <JoinedRoundSection
              entry={entry}
              profiles={roundProfiles}
              userID={userID}
              onRemoveForAll={onRemoveJoinedRound}
            />
          )}
          {!!hasSeveral && renderDrinkPicker()}
          {!!entry && !!canEdit && renderDrinkDetails(entry)}
          {!!entry && !!canClaim && (
            <Button
              large
              success
              style={styles.mt4}
              text={translate('sharedSessionClaims.mine')}
              onPress={() => onClaim?.(entry)}
              testID="drink-sheet-claim"
            />
          )}
          {!!entry && !!isLive && (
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
        </DrinkSheetBody>
      </View>
    </Modal>
  );
}

DrinkSheet.displayName = 'DrinkSheet';

export default DrinkSheet;
export type {DrinkSheetProps};
