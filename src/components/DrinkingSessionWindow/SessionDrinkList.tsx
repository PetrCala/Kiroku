import React, {useEffect, useState} from 'react';
import {View} from 'react-native';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {PressableWithFeedback} from '@components/Pressable';
import ClaimDrinksDoor from '@components/SharedSession/ClaimDrinksDoor';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useStyleUtils from '@hooks/useStyleUtils';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import {getSessionTimezone} from '@libs/DrinkingSessionUtils';
import {getSessionEntries} from '@libs/SessionEntries';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {
  getOwnRoundEntries,
  getSessionListItems,
  isLoggedByOther,
} from '@libs/SessionRounds';
import type {SessionListItem, SessionRound} from '@libs/SessionRounds';
import {getSharedTimelineEntries} from '@libs/SharedSessionTimeline';
import variables from '@styles/variables';
import * as DrinkRemoval from '@userActions/DrinkRemoval';
import * as DS from '@userActions/DrinkingSession';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import DrinkSheet from './DrinkSheet';
import SessionDrinksSheet from './SessionDrinksSheet';
import SessionListRow from './SessionListRow';
import type {UndoOffer} from './useSessionUndo';

const CHEVRON_SIZE = 16;

type SessionDrinkListProps = {
  /** The session whose drinks to show */
  session: DrinkingSession;

  /** The drink to draw attention to as its row appears: the one just added */
  highlightedEntryId?: SessionEntryId | null;

  /** Called right after a drink or a round was removed or handed on, with the
   *  way to take that back. A round's removal waits until that offer is gone
   *  (`actions/DrinkRemoval`), so it has to be put up. */
  onUndoOffer: (offer: UndoOffer) => void;

  /** How many of the newest drinks stay in sight */
  visibleCount?: number;

  /** Whether the sheet of every drink is open. The screen holds this: its own
   *  offer to undo makes way for the one in the sheet. */
  isAllDrinksVisible: boolean;

  /** Open or close the sheet of every drink */
  onAllDrinksVisibilityChange: (isVisible: boolean) => void;

  /** Called when the sheet of one drink opens and when it is gone again */
  onDrinkSheetVisibilityChange?: (isVisible: boolean) => void;

  /** The offer to undo that is up, for the sheet of every drink to show */
  undoOffer: UndoOffer | null;

  /** Take back what the offer is about */
  onUndo: (offer: UndoOffer) => void;

  /**
   * The whole shared session, when the session is shared and this device
   * holds it: everyone's drinks then show, each marked with who had it.
   */
  sharedSession?: SharedSession;

  /** The signed-in user, whose drinks and rounds are the ones they can change */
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
 *
 * In a shared session a round is one row, not one for each person it was for:
 * its sheet says who that was, and removing it takes back all of it.
 */
function SessionDrinkList({
  session,
  highlightedEntryId,
  onUndoOffer,
  visibleCount = CONST.SESSION.LAST_DRINKS_SHOWN,
  isAllDrinksVisible,
  onAllDrinksVisibilityChange,
  onDrinkSheetVisibilityChange,
  undoOffer,
  onUndo,
  sharedSession,
  userID,
}: SessionDrinkListProps) {
  const styles = useThemeStyles();
  const StyleUtils = useStyleUtils();
  const theme = useTheme();
  const {translate} = useLocalize();
  // The sheet keeps the drink (or round) it was opened for while it slides
  // away, so it does not empty out mid-animation.
  const [sheet, setSheet] = useState<{
    itemId: string | null;
    isVisible: boolean;
  }>({itemId: null, isVisible: false});
  // A drink picked from the whole session opens once that sheet is gone: two
  // sheets do not share the screen.
  const [pendingItemId, setPendingItemId] = useState<string | null>(null);

  // A shared session lists everyone's drinks. What the user can do with one
  // that isn't theirs is `SessionListRow`'s and `DrinkSheet`'s to say.
  const entries = sharedSession
    ? getSharedTimelineEntries(session, sharedSession, userID)
    : getSessionEntries(session);
  const items = getSessionListItems(entries);
  const shownItems = items.slice(-visibleCount);
  const hasMore = items.length > shownItems.length;
  // What "All" counts is drinks, as the totals above it do: a row can stand
  // for more than one.
  const drinkCount = entries.reduce((sum, entry) => sum + entry.count, 0);
  const timezone = getSessionTimezone(session);
  const isLive = !!session.ongoing;
  const sheetItem = items.find(item => item.id === sheet.itemId);
  let sheetEntries: SessionEntryWithId[] = [];
  if (sheetItem) {
    sheetEntries =
      sheetItem.kind === 'round'
        ? getOwnRoundEntries(sheetItem.round, userID)
        : [sheetItem.entry];
  }

  // Its drink can also go while the sheet is up, removed on another device.
  const isSheetVisible = sheet.isVisible ? !!sheetItem : false;
  useEffect(() => {
    onDrinkSheetVisibilityChange?.(isSheetVisible);
  }, [isSheetVisible, onDrinkSheetVisibilityChange]);

  const closeSheet = () =>
    setSheet(current => ({...current, isVisible: false}));

  const removeDrink = (entry: SessionEntryWithId) => {
    // Logging it again would put it outside its round, or make it the user's,
    // so its removal waits.
    const isHeld =
      isLive &&
      !!sharedSession &&
      (!!entry.round_id || entry.target_uid !== userID);
    if (isHeld && session.id) {
      DrinkRemoval.holdDrinkRemoval(session.id, entry.id, [entry.id]);
    } else {
      DS.removeSessionEntry(session.id, entry.id);
    }
    onUndoOffer({kind: 'drinkRemoved', id: entry.id, entry, isHeld});
  };

  // The drink stays in the session, as nobody's. `kind` is what the user said
  // about it: not mine, or meant for someone who isn't here yet.
  const handOnDrink = (
    entry: SessionEntryWithId,
    kind: 'drinkDeclined' | 'drinkGiven',
  ) => {
    if (!session.id) {
      return;
    }
    SharedSessionOps.declineEntry(session.id, entry.id);
    onUndoOffer({kind, id: entry.id, entry});
  };

  const claimDrink = (entry: SessionEntryWithId) => {
    if (!session.id) {
      return;
    }
    if (!SharedSessionOps.hasRoomToClaim(session.id, [entry.id])) {
      onUndoOffer({kind: 'claimRefused', id: String(Date.now())});
      return;
    }
    SharedSessionOps.claimEntries(session.id, [entry.id]);
  };

  const removeRound = (round: SessionRound) => {
    if (!session.id) {
      return;
    }
    DrinkRemoval.holdDrinkRemoval(
      session.id,
      round.id,
      round.entries.map(entry => entry.id),
    );
    onUndoOffer({kind: 'roundRemoved', id: round.id, round});
  };

  const removeItem = (item: SessionListItem) => {
    if (item.kind === 'round') {
      removeRound(item.round);
      return;
    }
    if (isLive && isLoggedByOther(item.entry, sharedSession, userID)) {
      handOnDrink(item.entry, 'drinkDeclined');
      return;
    }
    removeDrink(item.entry);
  };

  const openPendingItem = () => {
    if (!pendingItemId) {
      return;
    }
    setSheet({itemId: pendingItemId, isVisible: true});
    setPendingItemId(null);
  };

  return (
    <View style={styles.sessionDrinkStrip} testID="session-drink-strip">
      <View style={styles.sessionDrinkStripHeader}>
        <Text style={[styles.microCapsLabel, styles.flex1]} numberOfLines={1}>
          {translate('liveSessionScreen.lastDrinks')}
        </Text>
        {/* In the header's own room, so claiming takes none from logging. */}
        {!!isLive && (
          <ClaimDrinksDoor
            sessionId={session.id}
            sharedSession={sharedSession}
            userID={userID}
          />
        )}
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
          shownItems.map(item => (
            <SessionListRow
              key={item.id}
              item={item}
              timezone={timezone}
              onItemPress={() => setSheet({itemId: item.id, isVisible: true})}
              onItemRemove={removeItem}
              highlightedEntryId={highlightedEntryId}
              sharedSession={sharedSession}
              userID={userID}
              isLive={isLive}
              testIDPrefix="timeline-entry"
            />
          ))
        )}
      </View>
      <SessionDrinksSheet
        isVisible={isAllDrinksVisible}
        items={items}
        timezone={timezone}
        onClose={() => onAllDrinksVisibilityChange(false)}
        onItemPress={item => {
          setPendingItemId(item.id);
          onAllDrinksVisibilityChange(false);
        }}
        onItemRemove={removeItem}
        undoOffer={undoOffer}
        onUndo={onUndo}
        onModalHide={openPendingItem}
        sharedSession={sharedSession}
        userID={userID}
        isLive={isLive}
      />
      <DrinkSheet
        isVisible={isSheetVisible}
        entries={sheetEntries}
        round={sheetItem?.kind === 'round' ? sheetItem.round : undefined}
        session={session}
        sharedSession={sharedSession}
        userID={userID}
        onClose={closeSheet}
        onRemove={entry => {
          closeSheet();
          removeDrink(entry);
        }}
        onRemoveRound={round => {
          closeSheet();
          removeRound(round);
        }}
        onHandOn={(entry, kind) => {
          closeSheet();
          handOnDrink(entry, kind);
        }}
        onClaim={entry => {
          closeSheet();
          claimDrink(entry);
        }}
      />
    </View>
  );
}

SessionDrinkList.displayName = 'SessionDrinkList';

export default SessionDrinkList;
export type {SessionDrinkListProps};
