import React, {useEffect} from 'react';
import type {StyleProp, ViewStyle} from 'react-native';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import * as SessionDelete from '@userActions/SessionDelete';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';

type DeletedSessionBarProps = {
  /** Where it floats */
  style: StyleProp<ViewStyle>;
};

/**
 * "Friday deleted. Undo" for a few seconds after a session is deleted.
 *
 * Deleting a finished session asks nothing first, and this is what makes that
 * safe. It only shows the delete that's being held: how long it's held for, and
 * what happens then, is up to `actions/SessionDelete`. The clock stops while
 * the offer has the pointer or the focus, so that it doesn't go away from under
 * either.
 */
function DeletedSessionBar({style}: DeletedSessionBarProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [held] = useOnyx(ONYXKEYS.HELD_SESSION_DELETE);
  const isOffered = !!held && SessionDelete.isHeldByThisRun(held);

  // A bar that goes away under the pointer never hears it leave.
  useEffect(() => SessionDelete.resumeUndoWindow, []);

  return (
    // Always there, because a screen reader only speaks up about a change
    // inside a region it already knows.
    <View
      accessibilityLiveRegion="polite"
      style={[
        styles.deletedSessionBarPlace,
        styles.pointerEventsBoxNone,
        style,
      ]}>
      {isOffered ? (
        <View
          style={styles.deletedSessionBar}
          onPointerEnter={SessionDelete.pauseUndoWindow}
          onPointerLeave={SessionDelete.startUndoWindow}
          testID="deleted-session-bar">
          <Text
            style={[styles.sessionToastText, styles.flex1]}
            numberOfLines={1}>
            {translate('sessionMenu.deleted', {sessionName: held.sessionName})}
          </Text>
          <PressableWithFeedback
            accessibilityLabel={translate('liveSessionScreen.undo')}
            accessibilityRole={CONST.ROLE.BUTTON}
            onPress={SessionDelete.undoSessionDelete}
            onFocus={SessionDelete.pauseUndoWindow}
            onBlur={SessionDelete.startUndoWindow}
            style={styles.sessionToastAction}
            testID="deleted-session-undo">
            <Text style={styles.sessionToastActionText}>
              {translate('liveSessionScreen.undo')}
            </Text>
          </PressableWithFeedback>
        </View>
      ) : null}
    </View>
  );
}

DeletedSessionBar.displayName = 'DeletedSessionBar';

export default DeletedSessionBar;
