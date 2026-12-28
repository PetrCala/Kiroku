import React from 'react';
import type {ReactNode} from 'react';
import {View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type SessionBarProps = {
  /** What it says, on one line */
  children: ReactNode;

  /** The one thing it offers: "Undo", "Edit" */
  action: string;
  onAction: () => void;

  /** The pointer or the focus is on it, so it shouldn't go away now */
  onStay: () => void;

  /** Neither is any more */
  onLeave: () => void;

  testID: string;
  actionTestID: string;
};

/**
 * A line about a session with one thing to do about it, there for a few
 * seconds. It stands in a `SessionBarPlace`.
 */
function SessionBar({
  children,
  action,
  onAction,
  onStay,
  onLeave,
  testID,
  actionTestID,
}: SessionBarProps) {
  const styles = useThemeStyles();
  return (
    <View
      style={styles.deletedSessionBar}
      // Not on enter, which also fires when the bar comes up under a pointer
      // that was left there by the last tap.
      onPointerMove={onStay}
      onPointerLeave={onLeave}
      testID={testID}>
      {children}
      <PressableWithFeedback
        accessibilityLabel={action}
        accessibilityRole={CONST.ROLE.BUTTON}
        onPress={onAction}
        onFocus={onStay}
        onBlur={onLeave}
        style={styles.sessionToastAction}
        testID={actionTestID}>
        <Text style={styles.sessionToastActionText}>{action}</Text>
      </PressableWithFeedback>
    </View>
  );
}

SessionBar.displayName = 'SessionBar';

export default SessionBar;
