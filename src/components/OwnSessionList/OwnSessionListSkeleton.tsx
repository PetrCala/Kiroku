import React from 'react';
import {View} from 'react-native';
import SessionFeedSkeleton from '@components/SessionFeed/SessionFeedSkeleton';
import Skeleton from '@components/Skeleton';
import useThemeStyles from '@hooks/useThemeStyles';
import variables from '@styles/variables';

/** Enough cards to fill a tall phone. */
const CARD_COUNT = 5;

/** Stands in for the search field and the cards under it. */
function OwnSessionListSkeleton() {
  const styles = useThemeStyles();

  return (
    <View
      style={[styles.flex1, styles.overflowHidden, styles.appBG]}
      testID="own-sessions-loading">
      <View style={[styles.ph4, styles.pb4]}>
        <Skeleton
          height={variables.searchWindowHeight - styles.pb2.paddingBottom}
          radius={variables.borderRadiusSmall}
        />
      </View>
      <SessionFeedSkeleton count={CARD_COUNT} />
    </View>
  );
}

OwnSessionListSkeleton.displayName = 'OwnSessionListSkeleton';

export default OwnSessionListSkeleton;
