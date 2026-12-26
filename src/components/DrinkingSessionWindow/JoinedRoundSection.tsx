import React from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import type {RoundProfiles} from '@hooks/useRoundProfiles';
import useThemeStyles from '@hooks/useThemeStyles';
import {getJoinedMemberName, getRoundReach} from '@libs/JoinedSessionUtils';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import CONST from '@src/CONST';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import RoundPeople from './RoundPeople';

type JoinedRoundSectionProps = {
  /** The drink the sheet is about, in the user's own session */
  entry: SessionEntryWithId;

  /** The people behind the session's rounds */
  profiles: RoundProfiles;

  /** The signed-in user */
  userID: UserID | undefined;

  /** Take the round back from everybody it reached */
  onRemoveForAll?: (entry: SessionEntryWithId) => void;
};

/**
 * The part of a drink's sheet about the round it came in, in a joined session.
 * On the user's own drink it says who else got one, and takes all of them back.
 * On one somebody else logged, it says who. Any other drink has none of this.
 *
 * Everybody has a drink of their own from there on, so there is nobody to pick
 * and nothing of theirs to change, as there is in a shared session
 * (`RoundSection`).
 */
function JoinedRoundSection({
  entry,
  profiles,
  userID,
  onRemoveForAll,
}: JoinedRoundSectionProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  if (entry.poured_by) {
    return (
      <Text style={styles.sharedDrinkNote} testID="drink-logged-by">
        {translate('sharedSessionTable.loggedBy', {
          displayName:
            getJoinedMemberName(profiles, entry.poured_by) ??
            translate('sharedSessionLive.drinkOwner.someone'),
        })}
      </Text>
    );
  }

  const reach = getRoundReach(entry, profiles, userID);
  if (reach.length === 0) {
    return null;
  }
  return (
    <View testID="round-section">
      <View style={styles.roundSectionHeader}>
        <Text style={[styles.captureSheetLabel, styles.flexShrink1]}>
          {translate('sharedSessionTable.yourRound')}
        </Text>
        {!!onRemoveForAll && (
          <PressableWithFeedback
            accessibilityLabel={translate('joinedSession.rounds.removeForAll')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={() => onRemoveForAll(entry)}
            style={styles.roundSectionAction}
            testID="round-remove">
            <Text style={[styles.sessionDrinkStripDoorText, styles.textDanger]}>
              {translate('joinedSession.rounds.removeForAll')}
            </Text>
          </PressableWithFeedback>
        )}
      </View>
      <RoundPeople
        memberIDs={[
          ...(userID ? [userID] : []),
          ...reach.map(person => person.userID),
        ]}
        unclaimedCount={0}
        sharedSession={profiles}
        userID={userID}
      />
      <Text style={styles.sharedDrinkNote}>
        {translate('sharedSessionTable.ownDrinkNote')}
      </Text>
    </View>
  );
}

JoinedRoundSection.displayName = 'JoinedRoundSection';

export default JoinedRoundSection;
export type {JoinedRoundSectionProps};
