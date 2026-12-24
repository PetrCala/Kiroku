import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import GroupForm from '@components/Groups/GroupForm';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import useIsStillInFront from '@hooks/useIsStillInFront';
import useLocalize from '@hooks/useLocalize';
import {normalizeGroupName} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import {updateGroup} from '@userActions/Group';
import type {GroupChanges} from '@userActions/Group';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';

type EditGroupScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.EDIT
>;

/** Changing a group's name and picture, for its admins (docs/groups.md, 4.7). */
function EditGroupScreen({route}: EditGroupScreenProps) {
  const {groupID} = route.params;
  const {translate} = useLocalize();
  const isStillInFront = useIsStillInFront();

  return (
    <GroupScreenLayout
      testID={EditGroupScreen.displayName}
      groupID={groupID}
      title={translate('groups.edit.title')}
      isAllowed={permissions => permissions.canEdit}>
      {({group}) => (
        <GroupForm
          initialName={group.name}
          initialIcon={group.icon}
          submitText={translate('groups.edit.save')}
          failureText="groups.edit.couldNotSave"
          onSubmit={async ({name, pickedIcon}) => {
            // Only what's different: somebody else can be changing the rest.
            const changes: GroupChanges = {
              ...(normalizeGroupName(name) !== group.name && {name}),
              ...(pickedIcon &&
                pickedIcon !== group.icon && {icon: pickedIcon}),
            };
            if (Object.keys(changes).length > 0) {
              await updateGroup(groupID, changes);
            }
            if (isStillInFront()) {
              Navigation.goBack(ROUTES.GROUP_SETTINGS.getRoute(groupID));
            }
          }}
        />
      )}
    </GroupScreenLayout>
  );
}

EditGroupScreen.displayName = 'EditGroupScreen';

export default EditGroupScreen;
