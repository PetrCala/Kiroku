import React from 'react';
import {View} from 'react-native';
import ProfileImage from '@components/ProfileImage';
import SessionFeedOwner from '@components/SessionFeed/SessionFeedOwner';
import SessionNumberScale from '@components/SessionNumberBlock/SessionNumberScale';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import type {JoinedRow} from '@hooks/useJoinedRows';
import type {Timestamp} from '@src/types/onyx/OnyxCommon';
import getJoinedStateText from './getJoinedStateText';

/** A strip nothing has been drawn on. */
const EMPTY_STRIP = {
  units: 0,
  unitsColor: '',
  isBlackout: false,
  drinkBlocks: [],
};

type JoinedPendingRowProps = {
  row: JoinedRow;

  /** When it was like that, once it has to be said, see `useJoinedEntriesAge` */
  statedAsOf: Timestamp | null | undefined;
};

/**
 * Somebody whose numbers haven't got here yet: `JoinedPageRow` with a name and
 * where they stand. It's as high as that one, so nothing moves when they do.
 */
function JoinedPendingRow({row, statedAsOf}: JoinedPendingRowProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {userID, name, photoURL, isLive, endedAt} = row;
  const state = getJoinedStateText({isLive, endedAt, statedAsOf}, translate);
  const isSaidLive = isLive && statedAsOf === undefined;

  return (
    <View
      accessible
      accessibilityLabel={[name, state].filter(Boolean).join(', ')}
      style={styles.joinedFeedRow}
      testID={`joined-pending-${userID}`}>
      <View style={styles.joinedFeedRowContent}>
        <ProfileImage photoUrl={photoURL} style={styles.avatarSmallNormal} />
        <View style={styles.flex1}>
          <SessionFeedOwner name={name} isLive={isSaidLive} isPrivate={false} />
          <Text style={styles.mutedTextLabel} numberOfLines={1}>
            {isSaidLive ? '' : state}
          </Text>
        </View>
      </View>
      <SessionNumberScale numbers={EMPTY_STRIP} style={styles.mt2} />
    </View>
  );
}

JoinedPendingRow.displayName = 'JoinedPendingRow';

export default JoinedPendingRow;
