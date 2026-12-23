import React from 'react';
import {ActivityIndicator, View} from 'react-native';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import CONST from '@src/CONST';

type SessionFeedFooterProps = {
  /** Whether older sessions are on their way */
  isLoadingMore: boolean;

  /** Whether there may be older ones. Without any this is the end */
  hasMore: boolean;

  /** What the end says, when it isn't the end of everything as on Home */
  endText?: string;

  /** Scroll the list back up */
  onBackToTop: () => void;
};

/**
 * Under the last card of a feed: a spinner while older sessions load, and at the
 * very end a line that says so, with the way back up.
 */
function SessionFeedFooter({
  isLoadingMore,
  hasMore,
  endText,
  onBackToTop,
}: SessionFeedFooterProps) {
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();

  if (isLoadingMore) {
    return (
      <View style={[styles.alignItemsCenter, styles.p3]}>
        <ActivityIndicator
          size="small"
          color={theme.spinner}
          testID="session-feed-loading"
        />
      </View>
    );
  }
  if (hasMore) {
    return null;
  }
  return (
    <View style={styles.sessionFeedEnd} testID="session-feed-end">
      <Text style={[styles.mutedTextLabel, styles.textAlignCenter]}>
        {endText ?? translate('homeScreen.feed.end')}
      </Text>
      <PressableWithFeedback
        accessibilityLabel={translate('homeScreen.feed.backToTop')}
        accessibilityRole={CONST.ROLE.BUTTON}
        style={styles.sessionFeedBackToTop}
        onPress={onBackToTop}>
        <Text style={[styles.textLabel, styles.textStrong]}>
          {translate('homeScreen.feed.backToTop')}
        </Text>
      </PressableWithFeedback>
    </View>
  );
}

SessionFeedFooter.displayName = 'SessionFeedFooter';

export default SessionFeedFooter;
