import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * Changing a group's name and picture (docs/groups.md, 4.7).
 * TODO: only the header is here. The body is the next piece of the feature.
 */
function EditGroupScreen() {
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={EditGroupScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.edit.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
    </ScreenWrapper>
  );
}

EditGroupScreen.displayName = 'EditGroupScreen';

export default EditGroupScreen;
