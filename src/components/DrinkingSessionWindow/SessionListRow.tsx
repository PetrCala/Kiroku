import React from 'react';
import useLocalize from '@hooks/useLocalize';
import {isLoggedByOther} from '@libs/SessionRounds';
import type {SessionListItem} from '@libs/SessionRounds';
import {getSessionDrinkOwner} from '@libs/SharedSessionTimeline';
import type {SharedSession} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import type {SessionEntryId} from '@src/types/onyx/SessionEntries';
import type {SelectedTimezone} from '@src/types/onyx/UserData';
import SessionDrinkRow from './SessionDrinkRow';
import SessionRoundRow from './SessionRoundRow';

type SessionListRowProps = {
  /** The drink or the round the row shows */
  item: SessionListItem;

  /** The timezone the times are shown in: the session's */
  timezone: SelectedTimezone;

  /** Called with the row that was tapped */
  onItemPress: (item: SessionListItem) => void;

  /**
   * Called with the row that was swiped away. For a drink someone else logged
   * for the user that means "not mine": the drink isn't theirs to take out of
   * the session.
   */
  onItemRemove: (item: SessionListItem) => void;

  /** The drink to draw attention to as its row appears: the one just added */
  highlightedEntryId?: SessionEntryId | null;

  /** The whole shared session, when the session is shared */
  sharedSession?: SharedSession;

  /** The signed-in user, whose drinks and rounds are the ones they can change */
  userID?: UserID;

  /**
   * Whether the session is running. A past session's changes wait for its
   * Save, while a round is taken back, and a drink declined, at once; so
   * those are left to a running one.
   */
  isLive?: boolean;

  /** What the row's test id starts with; the drink's or round's id follows */
  testIDPrefix: string;
};

/**
 * One row of the session's drinks, wherever they are listed. The user can open
 * and swipe away their own drinks, open any round, and swipe away a round they
 * logged. Anyone else's drink is only shown.
 */
function SessionListRow({
  item,
  timezone,
  onItemPress,
  onItemRemove,
  highlightedEntryId,
  sharedSession,
  userID,
  isLive = false,
  testIDPrefix,
}: SessionListRowProps) {
  const {translate} = useLocalize();
  const testID = `${testIDPrefix}-${item.id}`;

  if (item.kind === 'round') {
    const {round} = item;
    const isOwnRound = !!userID && round.drink.author_uid === userID;
    return (
      <SessionRoundRow
        round={round}
        sharedSession={sharedSession}
        userID={userID}
        timezone={timezone}
        onPress={() => onItemPress(item)}
        onRemove={isOwnRound && isLive ? () => onItemRemove(item) : undefined}
        shouldFlash={round.entries.some(
          entry => entry.id === highlightedEntryId,
        )}
        testID={testID}
      />
    );
  }

  const {entry} = item;
  const owner = sharedSession
    ? getSessionDrinkOwner(entry, sharedSession, userID)
    : undefined;
  const isOwn = !owner || owner.kind === 'self';
  const isDeclinable = isLive && isLoggedByOther(entry, sharedSession, userID);
  return (
    <SessionDrinkRow
      entry={entry}
      timezone={timezone}
      onPress={isOwn ? () => onItemPress(item) : undefined}
      onRemove={isOwn ? () => onItemRemove(item) : undefined}
      removeLabel={
        isDeclinable ? translate('sharedSessionTable.notMine') : undefined
      }
      shouldFlash={entry.id === highlightedEntryId}
      owner={owner}
      testID={testID}
    />
  );
}

SessionListRow.displayName = 'SessionListRow';

export default SessionListRow;
export type {SessionListRowProps};
