import type {StackScreenProps} from '@react-navigation/stack';
import React, {useState} from 'react';
import {View} from 'react-native';
import {TabView} from 'react-native-tab-view';
import type {
  NavigationState,
  SceneRendererProps,
  TabDescriptor,
} from 'react-native-tab-view';
import getGroupMonthContent from '@components/Groups/getGroupMonthContent';
import GroupMonthOffer from '@components/Groups/GroupMonthOffer';
import GroupMonthProblem from '@components/Groups/GroupMonthProblem';
import GroupMonthSkeleton from '@components/Groups/GroupMonthSkeleton';
import GroupMonthTab from '@components/Groups/GroupMonthTab';
import GroupScreenLayout from '@components/Groups/GroupScreenLayout';
import type {LoadedGroupState} from '@components/Groups/GroupScreenLayout';
import GroupStopComparing from '@components/Groups/GroupStopComparing';
import StatisticsOffer from '@components/Groups/statistics/StatisticsOffer';
import ScrollView from '@components/ScrollView';
import TopTabBar, {TOP_TAB_COMMON_OPTIONS} from '@components/TopTabBar';
import type {TopTabRoute} from '@components/TopTabBar';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserDataVisibility from '@hooks/useCurrentUserDataVisibility';
import useGroupMonths from '@hooks/useGroupMonths';
import useGroupStatisticsEnabled from '@hooks/useGroupStatisticsEnabled';
import useIsStillInFront from '@hooks/useIsStillInFront';
import useLocalize from '@hooks/useLocalize';
import useStoredGroup from '@hooks/useStoredGroup';
import useThemeStyles from '@hooks/useThemeStyles';
import useWindowDimensions from '@hooks/useWindowDimensions';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {
  getFriendsInGroup,
  getGroupMonthRows,
  getGroupMonthToShow,
} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {GroupNavigatorParamList} from '@libs/Navigation/types';
import * as GroupActions from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import type {GroupID, GroupMonths} from '@src/types/onyx';

type GroupMonthScreenProps = StackScreenProps<
  GroupNavigatorParamList,
  typeof SCREENS.GROUP.MONTH
>;

/** The tabs, in order. Their keys are the months the server sends. */
const MONTH_KEYS: Array<keyof GroupMonths> = ['current', 'previous'];

/** How many rows to hold a place for: no use in more than fit the screen. */
const MAX_EXPECTED_ROWS = 6;

function renderTabBar(
  tabBarProps: SceneRendererProps & {
    navigationState: NavigationState<TopTabRoute>;
    options: Record<string, TabDescriptor<TopTabRoute>> | undefined;
  },
) {
  return <TopTabBar tabBarProps={tabBarProps} />;
}

type GroupMonthBodyProps = {
  groupID: GroupID;
  state: LoadedGroupState;
};

/** What's under the header once the group is there. */
function GroupMonthBody({groupID, state}: GroupMonthBodyProps) {
  const {group, userID, isOffline} = state;
  const styles = useThemeStyles();
  const {translate, preferredLocale} = useLocalize();
  const {windowWidth} = useWindowDimensions();
  const {friends, blocked} = useCurrentUserData();
  const dataVisibility = useCurrentUserDataVisibility();
  const isStatisticsEnabled = useGroupStatisticsEnabled();
  const monthsState = useGroupMonths(groupID);
  const {months, refresh} = monthsState;
  // Until the user picks one it's the month that has something to show.
  const [pickedIndex, setPickedIndex] = useState<number>();
  const isStillInFront = useIsStillInFront();
  const [isStopping, setIsStopping] = useState(false);
  const [stopErrorKind, setStopErrorKind] = useState<GroupErrorKind>();

  const content = getGroupMonthContent(
    monthsState,
    dataVisibility?.hide_from_all === true,
  );
  const expectedRowCount = Math.min(
    getFriendsInGroup(group, userID, friends, blocked).length + 1,
    MAX_EXPECTED_ROWS,
  );

  // It stays marked as stopping while the screen closes. The month is gone by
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

  if (content === 'offer') {
    // With statistics on, the month alone isn't offered to anybody any more.
    const Offer = isStatisticsEnabled ? StatisticsOffer : GroupMonthOffer;
    return isStopping ? null : (
      <ScrollView contentContainerStyle={styles.pv3}>
        <Offer
          groupID={groupID}
          isOffline={isOffline}
          onNotNow={() => Navigation.goBack(ROUTES.GROUP.getRoute(groupID))}
        />
      </ScrollView>
    );
  }

  // What the user agreed to stands, whatever keeps the rows away.
  const stopLink =
    monthsState.isSharing || isStopping ? (
      <GroupStopComparing
        isOffline={isOffline}
        onStop={stop}
        isStopping={isStopping}
        stopError={
          stopErrorKind
            ? translate(
                getGroupErrorTextPath(
                  stopErrorKind,
                  'groups.month.couldNotStop',
                ),
              )
            : undefined
        }
      />
    ) : null;
  if (content !== 'rows' && content !== 'loading') {
    return (
      <View style={styles.pt3}>
        <GroupMonthProblem
          content={content}
          onRetry={() => {
            refresh();
          }}
        />
        {stopLink}
      </View>
    );
  }

  const routes = [
    {key: MONTH_KEYS[0], title: translate('groups.month.title')},
    {key: MONTH_KEYS[1], title: translate('groups.month.lastMonth')},
  ];
  const renderScene = ({route}: SceneRendererProps & {route: TopTabRoute}) => {
    const month = months?.[route.key === 'previous' ? 'previous' : 'current'];
    return (
      <GroupMonthTab
        rows={
          months
            ? getGroupMonthRows({
                group,
                month,
                userID,
                friends,
                locale: preferredLocale,
              })
            : undefined
        }
        expectedRowCount={expectedRowCount}
        hasNoDaysYet={month?.days === 0}
        footer={stopLink}
        testID={`group-month-tab-${route.key}`}
      />
    );
  };

  return (
    <TabView
      navigationState={{
        index: pickedIndex ?? MONTH_KEYS.indexOf(getGroupMonthToShow(months)),
        routes,
      }}
      onIndexChange={setPickedIndex}
      renderScene={renderScene}
      renderTabBar={renderTabBar}
      lazy
      initialLayout={{width: windowWidth}}
      commonOptions={TOP_TAB_COMMON_OPTIONS}
    />
  );
}

GroupMonthBody.displayName = 'GroupMonthBody';

/** A group's month, this one and the last (docs/groups.md, 6 and 9.4). */
function GroupMonthScreen({route}: GroupMonthScreenProps) {
  const {groupID} = route.params;
  const {translate} = useLocalize();
  const {group, listItem} = useStoredGroup(groupID);
  return (
    <GroupScreenLayout
      testID={GroupMonthScreen.displayName}
      groupID={groupID}
      title={group?.name ?? listItem?.name ?? translate('groups.screenTitle')}
      loading={<GroupMonthSkeleton rowCount={MAX_EXPECTED_ROWS} />}>
      {state => (
        <GroupMonthBody key={groupID} groupID={groupID} state={state} />
      )}
    </GroupScreenLayout>
  );
}

GroupMonthScreen.displayName = 'GroupMonthScreen';

export default GroupMonthScreen;
