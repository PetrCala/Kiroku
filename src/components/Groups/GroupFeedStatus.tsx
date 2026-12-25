import React from 'react';
import {View} from 'react-native';
import SessionFeedSkeleton from '@components/SessionFeed/SessionFeedSkeleton';
import Text from '@components/Text';
import type {GroupFeedState} from '@hooks/useGroupFeed';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import GroupNotice from './GroupNotice';

type GroupFeedStatusProps = {
  feed: Pick<GroupFeedState, 'hasMore' | 'hasFailed' | 'loadMore'>;

  /** Whether what's above has settled, so cards may come in under it */
  isReady: boolean;
  isOffline: boolean;
};

/**
 * What the feed on a group's page says while it has no card: they're on their
 * way, there are none yet, or they didn't come.
 */
function GroupFeedStatus({feed, isReady, isOffline}: GroupFeedStatusProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {hasMore, hasFailed, loadMore} = feed;

  if (isReady && hasFailed) {
    return (
      <GroupNotice
        text={translate('groups.page.sessionsFailed')}
        // Offline it would only fail again, and it loads by itself after that.
        action={
          isOffline
            ? undefined
            : {
                text: translate('groups.tryAgain'),
                onPress: loadMore,
                testID: 'group-feed-retry',
              }
        }
        testID="group-feed-failed"
      />
    );
  }
  if (!isReady || hasMore) {
    return <SessionFeedSkeleton count={2} testID="group-feed-loading" />;
  }
  return (
    <View style={[styles.ph4, styles.pv2]} testID="group-feed-empty">
      <Text style={styles.headerText}>
        {translate('groups.page.noSessions')}
      </Text>
      <Text style={[styles.mutedTextLabel, styles.mt1]}>
        {translate('groups.page.noSessionsDetail')}
      </Text>
    </View>
  );
}

GroupFeedStatus.displayName = 'GroupFeedStatus';

export default GroupFeedStatus;
