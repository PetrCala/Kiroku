import React, {useState} from 'react';
import {View} from 'react-native';
import Button from '@components/Button';
import SessionFeedSkeleton from '@components/SessionFeed/SessionFeedSkeleton';
import Text from '@components/Text';
import type {JoinedPageStatus} from '@hooks/useJoinedPage';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {TranslationPaths} from '@src/languages/types';

const SKELETON_COUNT = 2;

const TEXT_PATHS = {
  gone: 'joinedSessionPage.gone',
  offline: 'joinedSessionPage.offline',
  failed: 'joinedSessionPage.couldNotLoad',
} as const satisfies Partial<Record<JoinedPageStatus, TranslationPaths>>;

type JoinedSessionStatusProps = {
  /** Why there's no session to show */
  status: Exclude<JoinedPageStatus, 'ready'>;

  /** Read the sessions again */
  refresh: () => Promise<void>;
};

/**
 * Instead of the sessions while there are none to show. Offline there's nothing
 * to try: they load by themselves after that.
 */
function JoinedSessionStatus({status, refresh}: JoinedSessionStatusProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [isRetrying, setIsRetrying] = useState(false);

  if (status === 'loading') {
    return (
      <View style={styles.pt2}>
        <SessionFeedSkeleton
          count={SKELETON_COUNT}
          testID="joined-page-loading"
        />
      </View>
    );
  }

  const retry = () => {
    setIsRetrying(true);
    refresh().finally(() => setIsRetrying(false));
  };

  return (
    <View
      style={[styles.fullScreenCenteredContent, styles.ph5]}
      testID={`joined-page-${status}`}>
      <Text style={[styles.textSupporting, styles.textAlignCenter]}>
        {translate(TEXT_PATHS[status])}
      </Text>
      {status === 'failed' && (
        <Button
          large
          text={translate('joinedSessionPage.tryAgain')}
          onPress={retry}
          isLoading={isRetrying}
          style={styles.mt5}
          testID="joined-page-retry"
        />
      )}
    </View>
  );
}

JoinedSessionStatus.displayName = 'JoinedSessionStatus';

export default JoinedSessionStatus;
