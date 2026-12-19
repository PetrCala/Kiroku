import React, {useState} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getSessionEntries} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {
  getSessionDrinkOwner,
  getSharedTimelineEntries,
} from '@libs/SharedSessionTimeline';
import variables from '@styles/variables';
import * as DS from '@userActions/DrinkingSession';
import CONST from '@src/CONST';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import DrinkSheet from './DrinkSheet';
import SessionDrinkRow from './SessionDrinkRow';
import SessionDrinksSheet from './SessionDrinksSheet';

const CHEVRON_SIZE = 16;

type SessionDrinkListProps = {
  /** The session whose drinks to show */
  session: DrinkingSession;

  /** The drink to draw attention to as its row appears: the one just added */
  highlightedEntryId?: SessionEntryId | null;

  /** Called with a drink right after it was removed, to offer the undo */
  onDrinkRemoved?: (entry: SessionEntryWithId) => void;

  /** How many of the newest drinks stay in sight */
  visibleCount?: number;

  /** Whether the sheet of every drink is open. The screen holds this: its own
   *  offer to undo makes way for the one in the sheet. */
  isAllDrinksVisible: boolean;

  /** Open or close the sheet of every drink */
  onAllDrinksVisibilityChange: (isVisible: boolean) => void;

  /** The drink just removed, for the sheet to offer to put back */
  removedDrink: SessionEntryWithId | null;

  /** Put the removed drink back */
  onUndoRemove: (entry: SessionEntryWithId) => void;

  /**
   * The whole shared session, when the session is shared and this device
   * holds it: everyone's drinks then show, each marked with who had it.
   */
  sharedSession?: SharedSession;

  /** The signed-in user, whose drinks are the ones they can change */
  userID?: UserID;
};

/**
 * The session's newest drinks, oldest of them first, as a short strip of one
 * height: the screen's room belongs to adding drinks, and the controls that
 * add one stay where they are however many there have been. The rest of the
 * session is behind "All", which opens every drink in a sheet, with rows that
 * behave like these. The rows fill the strip from the bottom, so the newest
 * drink is always on the bottom row, from the first drink on.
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
  visibleCount = CONST.SESSION.LAST_DRINKS_SHOWN,
  isAllDrinksVisible,
  onAllDrinksVisibilityChange,
  removedDrink,
  onUndoRemove,
  sharedSession,
  userID,
}: SessionDrinkListProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  // The sheet keeps the drink it was opened for while it slides away, so it
  // does not empty out mid-animation.
  const [sheet, setSheet] = useState<{
    entryId: SessionEntryId | null;
    isVisible: boolean;
  }>({entryId: null, isVisible: false});
  // A drink picked from the whole session opens once that sheet is gone: two
  // sheets do not share the screen.
  const [pendingEntryId, setPendingEntryId] = useState<SessionEntryId | null>(
    null,
  );

  // A shared session lists everyone's drinks; only the user's own can be
  // opened or swiped away (RFC §5.1: the server takes edits from a drink's
  // author or target).
  const entries = sharedSession
    ? getSharedTimelineEntries(session, sharedSession, userID)
    : getSessionEntries(session);
  const getOwner = (entry: SessionEntryWithId) =>
    sharedSession
      ? getSessionDrinkOwner(entry, sharedSession, userID)
      : undefined;
  const isOwnDrink = (entry: SessionEntryWithId) => {
    const owner = getOwner(entry);
    return !owner || owner.kind === 'self';
  };
  const shownEntries = entries.slice(-visibleCount);
  const hasMore = entries.length > shownEntries.length;
  // What "All" counts is drinks, as the totals above it do: a row can stand
  // for more than one.
  const drinkCount = entries.reduce((sum, entry) => sum + entry.count, 0);
  const timezone = session.timezone ?? CONST.DEFAULT_TIME_ZONE.selected;
  const sheetEntry = entries.find(entry => entry.id === sheet.entryId);

  const closeSheet = () =>
    setSheet(current => ({...current, isVisible: false}));

  const removeDrink = (entry: SessionEntryWithId) => {
    DS.removeSessionEntry(session.id, entry.id);
    onDrinkRemoved?.(entry);
  };

  const openPendingDrink = () => {
    if (!pendingEntryId) {
      return;
    }
    setSheet({entryId: pendingEntryId, isVisible: true});
    setPendingEntryId(null);
  };

  return (
    <View style={styles.sessionDrinkStrip} testID="session-drink-strip">
      <View style={styles.sessionDrinkStripHeader}>
        <Text style={styles.sessionDrinkStripLabel}>
          {translate('liveSessionScreen.lastDrinks')}
        </Text>
        {!!hasMore && (
          <PressableWithFeedback
            accessibilityLabel={translate(
              'liveSessionScreen.showAllDrinksLabel',
              {count: drinkCount},
            )}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={() => onAllDrinksVisibilityChange(true)}
            style={styles.sessionDrinkStripDoor}
            testID="session-drinks-door">
            <Text style={styles.sessionDrinkStripDoorText}>
              {translate('liveSessionScreen.showAllDrinks', {
                count: drinkCount,
              })}
            </Text>
            <Icon
              src={KirokuIcons.ArrowRight}
              fill={theme.icon}
              width={CHEVRON_SIZE}
              height={CHEVRON_SIZE}
            />
          </PressableWithFeedback>
        )}
      </View>
      {/* Room for every row the strip can show, taken from the start. The
          rows sit at its bottom, so a new drink always lands in the same
          place: the bottom row, pushing the older ones up. */}
      <View
        style={[
          StyleUtils.getMinimumHeight(
            visibleCount * variables.sessionDrinkRowHeight,
          ),
          entries.length > 0 && styles.justifyContentEnd,
        ]}
        testID="session-drink-strip-rows">
        {entries.length === 0 ? (
          <Text
            testID="session-timeline-empty"
            style={styles.sessionDrinkStripHint}>
            {translate('liveSessionScreen.drinksShowUpHere')}
          </Text>
        ) : (
          shownEntries.map(entry => {
            const isOwn = isOwnDrink(entry);
            return (
              <SessionDrinkRow
                key={entry.id}
                entry={entry}
                timezone={timezone}
                onPress={
                  isOwn
                    ? () => setSheet({entryId: entry.id, isVisible: true})
                    : undefined
                }
                onRemove={isOwn ? () => removeDrink(entry) : undefined}
                shouldFlash={entry.id === highlightedEntryId}
                owner={getOwner(entry)}
                testID={`timeline-entry-${entry.id}`}
              />
            );
          })
        )}
      </View>
      <SessionDrinksSheet
        isVisible={isAllDrinksVisible}
        entries={entries}
        timezone={timezone}
        onClose={() => onAllDrinksVisibilityChange(false)}
        onDrinkPress={entry => {
          setPendingEntryId(entry.id);
          onAllDrinksVisibilityChange(false);
        }}
        onDrinkRemove={removeDrink}
        removedDrink={removedDrink}
        onUndoRemove={onUndoRemove}
        onModalHide={openPendingDrink}
        getOwner={sharedSession ? getOwner : undefined}
      />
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
export type {SessionDrinkListProps};
