import React from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import * as SessionDelete from '@userActions/SessionDelete';
import ONYXKEYS from '@src/ONYXKEYS';
import SessionBar from './SessionBar';
import SessionBarPlace from './SessionBarPlace';

type DeletedSessionBarProps = {
  /** Where it floats */
  style: StyleProp<ViewStyle>;
};

/**
 * "Friday deleted. Undo" for a few seconds after a session is deleted.
 *
 * Deleting a finished session asks nothing first, and this is what makes that
 * safe. It only shows the delete that's being held: how long it's held for, and
 * what happens then, is up to `actions/SessionDelete`. With the pointer or the
 * focus on it there's more time, so that it doesn't go away from under either.
 */
function DeletedSessionBar({style}: DeletedSessionBarProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [held] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);
  const isOffered = !!held && SessionDelete.isHeldByThisRun(held);

  return (
    <SessionBarPlace style={style}>
      {isOffered ? (
        <SessionBar
          action={translate('liveSessionScreen.undo')}
          onAction={SessionDelete.undoSessionDelete}
          onStay={SessionDelete.extendUndoWindow}
          onLeave={SessionDelete.startUndoWindow}
          testID="deleted-session-bar"
          actionTestID="deleted-session-undo">
          <Text
            style={[styles.sessionToastText, styles.flex1]}
            numberOfLines={1}>
            {translate('sessionMenu.deleted', {sessionName: held.sessionName})}
          </Text>
        </SessionBar>
      ) : null}
    </SessionBarPlace>
  );
}

DeletedSessionBar.displayName = 'DeletedSessionBar';

export default DeletedSessionBar;
