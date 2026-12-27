import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useThemeStyles from '@hooks/useThemeStyles';
import RecapHeading from './RecapHeading';

type RecapNoticeProps = {
  /** "This session has already ended" */
  title: string;

  /** What became of what was added, and what can still be done. May be empty. */
  text: string;

  testID: string;
};

/**
 * In place of the night: its session isn't running any more, or it couldn't be
 * saved. What to do about it is on the buttons.
 */
function RecapNotice({title, text, testID}: RecapNoticeProps) {
  const styles = useThemeStyles();
  return (
    <View style={styles.recapNotice} testID={testID}>
      <RecapHeading
        shouldTakeFocus
        style={[styles.recapQuestionTitle, styles.textAlignCenter]}>
        {title}
      </RecapHeading>
      {!!text && (
        <Text style={[styles.recapNote, styles.textAlignCenter]}>{text}</Text>
      )}
    </View>
  );
}

RecapNotice.displayName = 'RecapNotice';

export default RecapNotice;
export type {RecapNoticeProps};
