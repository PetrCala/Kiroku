import type {StackScreenProps} from '@react-navigation/stack';
import React from 'react';
import {View} from 'react-native';
import {GroupStartButton} from '@components/Groups/GroupActionButtons';
import GroupPage from '@components/Groups/GroupPage';
import GroupUnavailable from '@components/Groups/GroupUnavailable';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import Icon from '@components/Icon';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import PressableWithoutFeedback from '@components/Pressable/PressableWithoutFeedback';
import ScreenWrapper from '@components/ScreenWrapper';
import useGroup from '@hooks/useGroup';
import useGroupSessionsEnabled from '@hooks/useGroupSessionsEnabled';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useLocalize from '@hooks/useLocalize';
import useTheme from '@hooks/useTheme';
import useThemeStyles from '@hooks/useThemeStyles';
import Navigation from '@libs/Navigation/Navigation';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';

type GroupScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.ROOT
>;

/** A group's page (docs/groups.md, 4.3). */
function GroupScreen({route}: GroupScreenProps) {
  const groupID = route?.params?.groupID;
  const styles = useThemeStyles();
  const theme = useTheme();
  const {translate} = useLocalize();
  const isEnabled = useGroupsEnabled();
  const areSessionsEnabled = useGroupSessionsEnabled();
  const state = useGroup(groupID);
  const {status, group, listItem, isOffline} = state;
  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  const isAvailable = status === 'ready' || status === 'loading';
  return (
    <ScreenWrapper testID={GroupScreen.displayName}>
      <HeaderWithBackButton
        title={group?.name ?? listItem?.name ?? translate('groups.screenTitle')}
        onBackButtonPress={() => Navigation.goBack()}
        shouldAlignTitleStart
        customRightButton={
          status === 'ready' && (
            <PressableWithoutFeedback
              accessibilityLabel={translate('groups.page.settingsA11y')}
              accessibilityRole={CONST.ROLE.BUTTON}
              onPress={() =>
                Navigation.navigate(ROUTES.GROUP_SETTINGS.getRoute(groupID))
              }
              style={styles.groupHeaderButton}
              testID="group-settings">
              <Icon src={KirokuIcons.ThreeDots} fill={theme.heading} />
            </PressableWithoutFeedback>
          )
        }
      />
      {isAvailable ? (
        <GroupPage key={groupID} groupID={groupID} state={state} />
      ) : (
        <GroupUnavailable state={state}>
          {/* Starting never waits for the group (docs/groups.md, 4.8). */}
          {status === 'failed' && areSessionsEnabled ? (
            <View style={[styles.flexRow, styles.mt5]}>
              <GroupStartButton
                groupID={groupID}
                isOffline={isOffline}
                isPrimary
              />
            </View>
          ) : null}
        </GroupUnavailable>
      )}
    </ScreenWrapper>
  );
}

GroupScreen.displayName = 'GroupScreen';

export default GroupScreen;
