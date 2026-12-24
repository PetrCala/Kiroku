import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {
  getMemberName,
  getRoundTargetIDs,
  getUnclaimedCount,
} from '@libs/SessionRounds';
import type {SessionRound} from '@libs/SessionRounds';
import {
  canClaimSharedEntry,
  canDeleteSharedEntry,
  canEditSharedEntry,
} from '@libs/SharedSessionRights';
import CONST from '@src/CONST';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionEntryTarget} from '@src/types/onyx/SessionEntries';
import RoundPeople from './RoundPeople';

const {UNCLAIMED_TARGET} = CONST.SHARED_SESSION;

type RoundSectionProps = {
  /** The round the sheet was opened for */
  round: SessionRound;

  /** The shared session it was logged in */
  sharedSession: SharedSession | undefined;

  /** The signed-in user */
  userID: UserID | undefined;

  /** Remove the whole round. Offered to whoever logged it, and to the host. */
  onRemove?: (round: SessionRound) => void;

  /** Whose drink the rest of the sheet is about, if anyone's */
  selectedTarget?: SessionEntryTarget;

  /**
   * Make the sheet about someone else's drink. Offered for the people whose
   * drink the user may change, remove or claim. Absent outside a live session.
   */
  onPick?: (target: SessionEntryTarget) => void;
};

/**
 * The part of a drink's sheet about the round it came in: who logged it, who
 * it was for, and for whoever logged it the way to take all of it back. They
 * can also open one person's drink from here, as the host can to remove it,
 * and anyone can open one that is there to claim.
 */
function RoundSection({
  round,
  sharedSession,
  userID,
  onRemove,
  selectedTarget,
  onPick,
}: RoundSectionProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  const authorID = round.drink.author_uid;
  const isOwnRound = !!userID && authorID === userID;
  const authorName =
    getMemberName(sharedSession, authorID) ??
    translate('sharedSessionLive.drinkOwner.someone');
  const canRemoveRound =
    isOwnRound ||
    round.entries.every(entry =>
      canDeleteSharedEntry(sharedSession, entry, userID),
    );

  const targetIDs = getRoundTargetIDs(round, userID);
  const canPick = (target: SessionEntryTarget) =>
    !!onPick &&
    round.entries.some(
      entry =>
        entry.target_uid === target &&
        (canDeleteSharedEntry(sharedSession, entry, userID) ||
          canClaimSharedEntry(sharedSession, entry, userID)),
    );
  const canPickPerson = targetIDs.some(
    target => target !== userID && canPick(target),
  );
  // With nobody else to pick, there is nothing to mark a choice among.
  const isChoice = canPickPerson || canPick(UNCLAIMED_TARGET);
  const selectedEntry = round.entries.find(
    entry => entry.target_uid === selectedTarget,
  );

  const renderNote = () => {
    if (!selectedEntry) {
      return null;
    }
    if (selectedTarget === userID) {
      return translate('sharedSessionTable.ownDrinkNote');
    }
    if (selectedTarget === UNCLAIMED_TARGET) {
      return translate('sharedSessionClaims.notClaimed');
    }
    return canEditSharedEntry(sharedSession, selectedEntry, userID)
      ? translate('sharedSessionClaims.personDrinkNote', {
          displayName:
            getMemberName(sharedSession, selectedEntry.target_uid) ??
            translate('sharedSessionLive.drinkOwner.someone'),
        })
      : null;
  };
  const note = [
    renderNote(),
    canPickPerson && (!selectedEntry || selectedTarget === userID)
      ? translate('sharedSessionClaims.tapName')
      : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <View testID="round-section">
      <View style={styles.roundSectionHeader}>
        <Text style={[styles.captureSheetLabel, styles.flexShrink1]}>
          {isOwnRound
            ? translate('sharedSessionTable.yourRound')
            : translate('sharedSessionTable.roundBy', {
                displayName: authorName,
              })}
        </Text>
        {!!canRemoveRound && !!onRemove && (
          <PressableWithFeedback
            accessibilityLabel={translate('sharedSessionTable.removeRound')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={() => onRemove(round)}
            style={styles.roundSectionAction}
            testID="round-remove">
            <Text style={[styles.sessionDrinkStripDoorText, styles.textDanger]}>
              {translate('sharedSessionTable.removeRound')}
            </Text>
          </PressableWithFeedback>
        )}
      </View>
      <RoundPeople
        memberIDs={targetIDs}
        unclaimedCount={getUnclaimedCount(round)}
        sharedSession={sharedSession}
        userID={userID}
        selectedTarget={isChoice ? selectedTarget : undefined}
        getOnPress={target =>
          canPick(target) ? () => onPick?.(target) : undefined
        }
      />
      {note ? <Text style={styles.sharedDrinkNote}>{note}</Text> : null}
    </View>
  );
}

type LoggedByLineProps = {
  /** A drink someone else logged, or one that isn't the user's */
  entry: SessionEntryWithId;

  /** The shared session it was logged in */
  sharedSession: SharedSession | undefined;

  /** The signed-in user */
  userID: UserID | undefined;
};

/**
 * Whose a drink is, when it isn't the user's, and who logged it, when neither
 * they nor the user did.
 */
function LoggedByLine({entry, sharedSession, userID}: LoggedByLineProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {author_uid: authorID, target_uid: targetID} = entry;
  const nameOf = (memberID: UserID) =>
    getMemberName(sharedSession, memberID) ??
    translate('sharedSessionLive.drinkOwner.someone');

  const parts: string[] = [];
  if (targetID === UNCLAIMED_TARGET) {
    parts.push(translate('sharedSessionClaims.notClaimed'));
  } else if (targetID !== userID) {
    parts.push(
      translate('sharedSessionClaims.drinkFor', {
        displayName: nameOf(targetID),
      }),
    );
  }
  if (authorID !== userID && authorID !== targetID) {
    parts.push(
      translate('sharedSessionTable.loggedBy', {displayName: nameOf(authorID)}),
    );
  }
  return (
    <Text style={styles.sharedDrinkNote} testID="drink-logged-by">
      {parts.join(targetID === UNCLAIMED_TARGET ? ' ' : ' · ')}
    </Text>
  );
}

LoggedByLine.displayName = 'LoggedByLine';
RoundSection.displayName = 'RoundSection';

export default RoundSection;
export {LoggedByLine};
export type {LoggedByLineProps, RoundSectionProps};
