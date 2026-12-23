import React from 'react';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import Navigation from '@libs/Navigation/Navigation';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * Making a group: its name and picture (docs/groups.md, 4.2).
 * TODO: only the header is here. The body is the next piece of the feature.
 */
function CreateGroupScreen() {
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper testID={CreateGroupScreen.displayName}>
      <HeaderWithBackButton
        title={translate('groups.create.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
    </ScreenWrapper>
  );
}

CreateGroupScreen.displayName = 'CreateGroupScreen';

export default CreateGroupScreen;
