import React, {useState} from 'react';
import GroupForm from '@components/Groups/GroupForm';
import type {GroupFormValues} from '@components/Groups/GroupForm';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useIsStillInFront from '@hooks/useIsStillInFront';
import useLocalize from '@hooks/useLocalize';
import {getRandomGroupIcon} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import {createGroup, generateGroupID} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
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

  const create = async ({name, pickedIcon}: GroupFormValues) => {
    const createdID = await createGroup({
      name,
      icon: pickedIcon ?? initialIcon,
      groupID,
    });
    // Whoever left meanwhile finds it on the Friends tab.
    if (!isStillInFront()) {
      return;
    }
    Navigation.navigate(
      ROUTES.GROUP.getRoute(createdID),
      CONST.NAVIGATION.TYPE.UP,
    );
    Navigation.navigate(ROUTES.GROUP_INVITE.getRoute(createdID));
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
        initialName=""
        initialIcon={initialIcon}
        submitText={translate('groups.create.submit')}
        failureText="groups.create.couldNotCreate"
        onSubmit={create}
      />
    </ScreenWrapper>
  );
}

CreateGroupScreen.displayName = 'CreateGroupScreen';

export default CreateGroupScreen;
