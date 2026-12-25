import type {StackScreenProps} from '@react-navigation/stack';
import React, {useState} from 'react';
import {View} from 'react-native';
import GroupMonthProblem from '@components/Groups/GroupMonthProblem';
import GroupQuietLink from '@components/Groups/GroupQuietLink';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import type {LoadedGroupState} from '@components/Groups/GroupScreenLayout';
import GroupStopComparing from '@components/Groups/GroupStopComparing';
import Comparison from '@components/Groups/statistics/Comparison';
import StatisticsOffer from '@components/Groups/statistics/StatisticsOffer';
import {StatisticsScreenSkeleton} from '@components/Groups/statistics/StatisticsSkeleton';
import ScrollView from '@components/ScrollView';
import useCurrentUserDataVisibility from '@hooks/useCurrentUserDataVisibility';
import useGroupStatisticsEnabled from '@hooks/useGroupStatisticsEnabled';
import useIsStillInFront from '@hooks/useIsStillInFront';
import useLocalize from '@hooks/useLocalize';
import useStoredGroup from '@hooks/useStoredGroup';
import useThemeStyles from '@hooks/useThemeStyles';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import Navigation from '@libs/Navigation/Navigation';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import * as GroupActions from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {GroupID} from '@src/types/onyx';

type GroupStatisticsScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.STATISTICS
>;

/** How many rows to hold a place for before the group is there. */
const EXPECTED_ROWS = 6;

type GroupStatisticsBodyProps = {
  groupID: GroupID;
  state: LoadedGroupState;
};

/** What's under the header once the group is there. */
function GroupStatisticsBody({groupID, state}: GroupStatisticsBodyProps) {
  const {group, isOffline} = state;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const isHiddenFromAll =
    useCurrentUserDataVisibility()?.hide_from_all === true;
  const isStillInFront = useIsStillInFront();
  const [isStopping, setIsStopping] = useState(false);
  const [stopErrorKind, setStopErrorKind] = useState<GroupErrorKind>();
  const isSharing = !!group.shares_statistics;

  // It stays marked as stopping while the screen closes. The figures are gone by
  // then, and the offer to compare would show up on the way out.
  const stop = () => {
    setStopErrorKind(undefined);
    setIsStopping(true);
    GroupActions.setGroupCompare(groupID, false)
      .then(() => {
        if (isStillInFront()) {
          Navigation.goBack(ROUTES.GROUP.getRoute(groupID));
          return;
        }
        setIsStopping(false);
      })
      .catch((error: unknown) => {
        setStopErrorKind(GroupActions.getGroupErrorKind(error));
        setIsStopping(false);
      });
  };

  const footer = (
    <GroupStopComparing
      isOffline={isOffline}
      onStop={stop}
      isStopping={isStopping}
      stopError={
        stopErrorKind
          ? translate(
              getGroupErrorTextPath(stopErrorKind, 'groups.month.couldNotStop'),
            )
          : undefined
      }>
      <GroupQuietLink
        text={translate('groups.statistics.changeSharing')}
        onPress={() =>
          Navigation.navigate(ROUTES.GROUP_SHARING.getRoute(groupID))
        }
        isDisabled={isStopping}
        testID="group-statistics-change-sharing"
      />
    </GroupStopComparing>
  );

  if (isHiddenFromAll) {
    return (
      <View style={styles.pt3}>
        <GroupMonthProblem content="hidden" onRetry={() => {}} />
        {isSharing ? footer : null}
      </View>
    );
  }
  if (isSharing) {
    return <Comparison groupID={groupID} state={state} footer={footer} />;
  }
  return isStopping ? null : (
    <ScrollView contentContainerStyle={styles.pv3}>
      <StatisticsOffer
        groupID={groupID}
        isOffline={isOffline}
        onNotNow={() => Navigation.goBack(ROUTES.GROUP.getRoute(groupID))}
      />
    </ScrollView>
  );
}

/** The figures of a group's people side by side (docs/group-statistics.md, 4). */
function GroupStatisticsScreen({route}: GroupStatisticsScreenProps) {
  const {groupID} = route.params;
  const {translate} = useLocalize();
  const isEnabled = useGroupStatisticsEnabled();
  const {group, listItem} = useStoredGroup(groupID);
  if (!isEnabled) {
    return <NotFoundScreen />;
  }

  return (
    <GroupScreenLayout
      testID={GroupStatisticsScreen.displayName}
      groupID={groupID}
      title={translate('groups.statistics.title')}
      subtitle={
        group?.name ?? listItem?.name ?? translate('groups.screenTitle')
      }
      loading={<StatisticsScreenSkeleton rowCount={EXPECTED_ROWS} />}>
      {state => (
        <GroupStatisticsBody key={groupID} groupID={groupID} state={state} />
      )}
    </GroupScreenLayout>
  );
}

GroupStatisticsBody.displayName = 'GroupStatisticsBody';
GroupStatisticsScreen.displayName = 'GroupStatisticsScreen';

export default GroupStatisticsScreen;
