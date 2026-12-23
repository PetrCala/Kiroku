import {useState} from 'react';
import useGroupList from '@hooks/useGroupList';
import useLocalize from '@hooks/useLocalize';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {WaitingNotification} from '@libs/NotificationCenter/types';
import {respondToGroupInvite} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {GroupID} from '@src/types/onyx';
import type {Errors} from '@src/types/onyx/OnyxCommon';

const TYPE = CONST.NOTIFICATIONS.TYPE.GROUP_INVITE;

/** The invites to groups the user hasn't answered. None with groups off. */
function useWaitingGroupInvites(): WaitingNotification[] {
  const {translate} = useLocalize();
  const {invites} = useGroupList();
  // More than one can be on its way.
  const [decliningIDs, setDecliningIDs] = useState<GroupID[]>([]);
  const [failedDecline, setFailedDecline] = useState<{
    groupID: GroupID;
    errors: Errors;
  } | null>(null);

  // The invite leaves the list when the server has it, and the row is dimmed
  // until then.
  const decline = (groupID: GroupID) => {
    setFailedDecline(null);
    setDecliningIDs(current => [...current, groupID]);
    respondToGroupInvite(groupID, false)
      .catch(() =>
        setFailedDecline({
          groupID,
          errors: ErrorUtils.getMicroSecondOnyxErrorWithTranslationKey(
            'groups.invites.declineFailed',
          ),
        }),
      )
      .finally(() =>
        setDecliningIDs(current => current.filter(id => id !== groupID)),
      );
  };

  return invites.map(({groupID, name: groupName, invited_by: actorID}) => {
    const route = ROUTES.GROUP_INVITED.getRoute(groupID);
    return {
      type: TYPE,
      key: `${TYPE}:${groupID}`,
      actorID,
      text: translate('notificationCenter.text.groupInvite', {groupName}),
      route,
      accept: {
        text: translate('groups.invites.join'),
        accessibilityLabel: translate('groups.invites.joinA11y', {groupName}),
        // Never joins by itself: the screen says first what joining shows. So
        // it stays on without a connection.
        onPress: () => Navigation.navigate(route),
        needsNetwork: false,
      },
      decline: {
        accessibilityLabel: translate('groups.invites.declineA11y', {
          groupName,
        }),
        onPress: () => decline(groupID),
      },
      needsNetwork: true,
      pendingAction: decliningIDs.includes(groupID)
        ? CONST.RED_BRICK_ROAD_PENDING_ACTION.DELETE
        : undefined,
      errors:
        failedDecline?.groupID === groupID ? failedDecline.errors : undefined,
      onDismissErrors: () => setFailedDecline(null),
    };
  });
}

export default useWaitingGroupInvites;
