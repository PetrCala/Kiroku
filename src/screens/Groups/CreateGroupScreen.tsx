import React, {useRef, useState} from 'react';
import GroupForm from '@components/Groups/GroupForm';
import type {
  GroupFormHandle,
  GroupFormValues,
} from '@components/Groups/GroupForm';
import {useOwnGroupCount} from '@components/Groups/useCrewLimitSheet';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import PlusLimitGate from '@components/PlusLimitSheet/PlusLimitGate';
import usePlusLimitSheet from '@components/PlusLimitSheet/usePlusLimitSheet';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useIsStillInFront from '@hooks/useIsStillInFront';
import useLocalize from '@hooks/useLocalize';
import {getRandomGroupIcon} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import getPlusLimitRefusal from '@libs/Plus/refusal';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import {createGroup, generateGroupID} from '@userActions/GroupMembership';
import ROUTES from '@src/ROUTES';

/**
 * Making a group: its name and picture (docs/groups.md, 4.2). The next screen
 * invites people, because a group of one isn't one yet, and leaving that leads
 * to the group's page.
 */
function CreateGroupScreen() {
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  const isStillInFront = useIsStillInFront();
  // One id for as long as the screen is open, so trying again after an answer
  // that got lost can't make a second group.
  const [groupID] = useState(generateGroupID);
  const [initialIcon] = useState(() => getRandomGroupIcon());

  const formRef = useRef<GroupFormHandle>(null);
  const ownGroupCount = useOwnGroupCount(groupID);
  const {isBlocked, show, sheet} = usePlusLimitSheet('OWN_CREWS');

  const create = async ({name, pickedIcon}: GroupFormValues) => {
    if (isBlocked(ownGroupCount)) {
      show();
      return;
    }
    const createdID = await createGroup({
      name,
      icon: pickedIcon ?? initialIcon,
      groupID,
    }).catch((error: unknown) => {
      const refusal = getPlusLimitRefusal(error);
      if (refusal && show(undefined, refusal.limit)) {
        return null;
      }
      throw error;
    });
    if (!createdID) {
      return;
    }
    // Whoever left meanwhile finds it on the Friends tab.
    if (!isStillInFront()) {
      return;
    }
    Navigation.replaceAndOpen(
      ROUTES.GROUP.getRoute(createdID),
      ROUTES.GROUP_INVITE.getRoute(createdID),
    );
  };

  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={CreateGroupScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.create.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
      <GroupForm
        ref={formRef}
        initialName=""
        initialIcon={initialIcon}
        submitText={translate('groups.create.submit')}
        failureText="groups.create.couldNotCreate"
        onSubmit={create}
      />
      {/* The name and the picture are still there, so it's sent again as it was
          once there's room. */}
      <PlusLimitGate sheet={sheet} onGoOn={() => formRef.current?.submit()} />
    </ScreenWrapper>
  );
}

CreateGroupScreen.displayName = 'CreateGroupScreen';

export default CreateGroupScreen;
