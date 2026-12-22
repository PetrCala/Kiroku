import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {
  getMemberName,
  getOwnRoundEntries,
  getRoundTargetIDs,
  getUnclaimedCount,
} from '@libs/SessionRounds';
import type {SessionRound} from '@libs/SessionRounds';
import CONST from '@src/CONST';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import RoundPeople from './RoundPeople';

type RoundSectionProps = {
  /** The round the sheet was opened for */
  round: SessionRound;

  /** The shared session it was logged in */
  sharedSession: SharedSession | undefined;

  /** The signed-in user */
  userID: UserID | undefined;

  /** Remove the whole round. Offered to whoever logged it. */
  onRemove?: (round: SessionRound) => void;
};

/**
 * The part of a drink's sheet about the round it came in: who logged it, who
 * it was for, and for whoever logged it the way to take all of it back.
 */
function RoundSection({
  round,
  sharedSession,
  userID,
  onRemove,
}: RoundSectionProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  const authorID = round.drink.author_uid;
  const isOwnRound = !!userID && authorID === userID;
  const authorName =
    getMemberName(sharedSession, authorID) ??
    translate('sharedSessionLive.drinkOwner.someone');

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
        {!!isOwnRound && !!onRemove && (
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
        memberIDs={getRoundTargetIDs(round, userID)}
        unclaimedCount={getUnclaimedCount(round)}
        sharedSession={sharedSession}
        userID={userID}
      />
      {getOwnRoundEntries(round, userID).length > 0 && (
        <Text style={styles.sharedDrinkNote}>
          {translate('sharedSessionTable.ownDrinkNote')}
        </Text>
      )}
    </View>
  );
}

type LoggedByLineProps = {
  /** A drink someone else logged for the user */
  entry: SessionEntryWithId;

  /** The shared session it was logged in */
  sharedSession: SharedSession | undefined;
};

/** Who logged a drink, for one the user did not log themselves. */
function LoggedByLine({entry, sharedSession}: LoggedByLineProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  return (
    <Text style={styles.sharedDrinkNote} testID="drink-logged-by">
      {translate('sharedSessionTable.loggedBy', {
        displayName:
          getMemberName(sharedSession, entry.author_uid) ??
          translate('sharedSessionLive.drinkOwner.someone'),
      })}
    </Text>
  );
}

LoggedByLine.displayName = 'LoggedByLine';
RoundSection.displayName = 'RoundSection';

export default RoundSection;
export {LoggedByLine};
export type {LoggedByLineProps, RoundSectionProps};
