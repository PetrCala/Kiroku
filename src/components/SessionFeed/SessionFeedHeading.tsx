import React from 'react';
import {View} from 'react-native';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {NewFeedItems} from '@libs/SessionFeed';
import CONST from '@src/CONST';

type SessionFeedHeadingProps = {
  newItems: Pick<NewFeedItems, 'count' | 'isWholePage'>;
};

/** The feed's heading and, beside it, how many friends' sessions are new. */
function SessionFeedHeading({newItems}: SessionFeedHeadingProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {count, isWholePage} = newItems;

  return (
    <View style={styles.sessionFeedHeading}>
      <Text
        style={[styles.periodHeaderLabelText, styles.sessionFeedHeadingText]}
        numberOfLines={1}
        role={CONST.ROLE.HEADING}>
        {translate('homeScreen.feed.title')}
      </Text>
      {count > 0 && (
        <View style={styles.sessionFeedNewChip} testID="session-feed-new">
          <Text style={[styles.textLabel, styles.textStrong]}>
            {translate('homeScreen.feed.newItems', {count, isWholePage})}
          </Text>
        </View>
      )}
    </View>
  );
}

SessionFeedHeading.displayName = 'SessionFeedHeading';

export default SessionFeedHeading;
