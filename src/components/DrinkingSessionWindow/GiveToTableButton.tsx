import React from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionEntryWithId} from '@libs/SessionEntries';
import {isOwnDrinkToGive} from '@libs/SessionRounds';
import {getRoundTargets} from '@libs/SharedSessionRights';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type GiveToTableButtonProps = {
  /** The drink the sheet is about */
  entry: SessionEntryWithId;

  /** The whole shared session, when the session is shared */
  sharedSession: SharedSession | undefined;

  /** The signed-in user */
  userID: UserID | undefined;

  /** Give the drink to whoever claims it */
  onPress: () => void;
};

/**
 * The `'give'` way to log a drink for someone who hasn't joined yet (contract
 * 2.6): the drink is logged like any other, and this makes it nobody's until
 * they join and claim it. Only for a drink the user logged for themselves, and
 * only while there is a table to give it to.
 */
function GiveToTableButton({
  entry,
  sharedSession,
  userID,
  onPress,
}: GiveToTableButtonProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();

  if (
    !isOwnDrinkToGive(entry, sharedSession, userID) ||
    getRoundTargets(sharedSession).length < 2
  ) {
    return null;
  }

  return (
    <View style={styles.mt4}>
      <Button
        large
        text={translate('sharedSessionTable.giveToTable')}
        onPress={onPress}
        testID="drink-sheet-give"
      />
      <Text style={styles.sharedDrinkNote}>
        {translate('sharedSessionTable.giveToTableNote')}
      </Text>
    </View>
  );
}

GiveToTableButton.displayName = 'GiveToTableButton';

export default GiveToTableButton;
export type {GiveToTableButtonProps};
