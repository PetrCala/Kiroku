import React from 'react';
import {View} from 'react-native';
import type {StyleProp, ViewStyle} from 'react-native';
import {PressableWithoutFeedback} from '@components/Pressable';
import SessionNumberBlock from '@components/SessionNumberBlock';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import type {SessionNumbers} from '@libs/SessionNumbers';
import type {SessionReplayDrive} from '@libs/SessionReplay';

type SessionPageNumberProps = {
  /** What its test ids begin with: the page's own word, as on its photos. */
  testID: string;

  /** What to draw */
  numbers: SessionNumbers;

  /** A play of the session replay */
  replay?: SessionReplayDrive;

  /**
   * A tap on the number, when the night can be played again. Left out, the
   * number takes no tap.
   */
  onPress?: () => void;

  /** The gap above it */
  style?: StyleProp<ViewStyle>;
};

/**
 * The top of a session page when the session has no photo
 * (docs/session-feed.md, 8.7): the number under the session's name, and the
 * scale running edge to edge on the page, as it does under a photo. It closes
 * the top of the page.
 *
 * Hidden from screen readers: the page's label says the numbers, the blackout
 * included, and a replay adds nothing to them.
 */
function SessionPageNumber({
  testID,
  numbers,
  replay,
  onPress,
  style,
}: SessionPageNumberProps) {
  const styles = useThemeStyles();
  const theme = useTheme();

  return (
    <View
      style={style}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      {onPress ? (
        // Not a button to a screen reader, for the same reason.
        <PressableWithoutFeedback
          accessible={false}
          onPress={onPress}
          testID={`${testID}-replay`}>
          <SessionNumberBlock
            numbers={numbers}
            surfaceColor={theme.appBG}
            rowStyle={styles.ph4}
            scaleStyle={styles.sessionPageScale}
            replay={replay}
          />
        </PressableWithoutFeedback>
      ) : (
        <SessionNumberBlock
          numbers={numbers}
          surfaceColor={theme.appBG}
          rowStyle={styles.ph4}
          scaleStyle={styles.sessionPageScale}
        />
      )}
    </View>
  );
}

SessionPageNumber.displayName = 'SessionPageNumber';

export default SessionPageNumber;
export type {SessionPageNumberProps};
