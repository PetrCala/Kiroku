import React, {useEffect, useRef, useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import {PressableWithFeedback} from '@components/Pressable';
import Text from '@components/Text';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useSteadyPress from '@hooks/useSteadyPress';
import useThemeStyles from '@hooks/useThemeStyles';
import type {GroupInviteEntry} from '@libs/GroupUtils';
import * as Profile from '@userActions/Profile';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import GroupInviteRow from './GroupInviteRow';

/** How many invites show before the rest is folded away. */
const MAX_INVITES_SHOWN = 2;

type GroupInviteRowsProps = {
  /** The invites waiting for an answer, the newest first */
  invites: GroupInviteEntry[];
};

/**
 * The invites to groups on the Friends tab: two rows at most, and "and 1 more"
 * that opens the rest, so that any number of them leaves the friends in sight.
 */
function GroupInviteRows({invites}: GroupInviteRowsProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
  const [isExpanded, setIsExpanded] = useState(false);

  const shownInvites = isExpanded
    ? invites
    : invites.slice(0, MAX_INVITES_SHOWN);
  const foldedCount = invites.length - MAX_INVITES_SHOWN;
  const answerIfSteady = useSteadyPress(
    shownInvites.map(invite => invite.groupID).join(),
  );

  // Whoever invites is a friend, so the profile is usually here. Ask for the
  // ones that aren't, once each; until they land the row says "Someone".
  const requestedIDsRef = useRef(new Set<string>());
  const missingKey = shownInvites
    .map(invite => invite.invited_by)
    .filter(userID => !!userID && !userDataList?.[userID]?.profile)
    .join(',');
  useEffect(() => {
    if (!missingKey || isOffline) {
      return;
    }
    const toRequest = [...new Set(missingKey.split(','))].filter(
      userID => !requestedIDsRef.current.has(userID),
    );
    if (toRequest.length === 0) {
      return;
    }
    toRequest.forEach(userID => requestedIDsRef.current.add(userID));
    Profile.fetchUserProfiles(toRequest).catch(() => undefined);
  }, [missingKey, isOffline]);

  return (
    <>
      {shownInvites.map(invite => (
        <GroupInviteRow
          key={invite.groupID}
          invite={invite}
          inviterName={userDataList?.[invite.invited_by]?.profile?.display_name}
          onAnswer={answerIfSteady}
        />
      ))}
      {foldedCount > 0 && (
        <PressableWithFeedback
          accessibilityLabel={translate(
            isExpanded ? 'groups.invites.less' : 'groups.invites.moreA11y',
          )}
          accessibilityRole={CONST.ROLE.BUTTON}
          accessibilityState={{expanded: isExpanded}}
          onPress={() => setIsExpanded(!isExpanded)}
          style={styles.groupInvitesMore}
          testID="group-invites-more">
          <Text style={[styles.mutedTextLabel, styles.textStrong]}>
            {isExpanded
              ? translate('groups.invites.less')
              : translate('groups.invites.more', {count: foldedCount})}
          </Text>
        </PressableWithFeedback>
      )}
    </>
  );
}

GroupInviteRows.displayName = 'GroupInviteRows';

export default GroupInviteRows;
