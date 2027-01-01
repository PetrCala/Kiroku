import {useFocusEffect} from '@react-navigation/native';
import {FlashList} from '@shopify/flash-list';
import type {FlashListRef, ListRenderItemInfo} from '@shopify/flash-list';
import React, {useCallback, useRef, useState} from 'react';
import {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import {useUserData} from '@components/OnyxProvider';
import {
  getFeedCardType,
  getFeedItemKey,
} from '@components/SessionFeed/feedList';
import openFeedProfile from '@components/SessionFeed/openFeedProfile';
import openFeedSession from '@components/SessionFeed/openFeedSession';
import SessionFeedCard from '@components/SessionFeed/SessionFeedCard';
import SessionFeedFooter from '@components/SessionFeed/SessionFeedFooter';
import SessionFeedMenu from '@components/SessionFeed/SessionFeedMenu';
import FriendListSectionHeader from '@components/Social/FriendListSectionHeader';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserDataVisibility from '@hooks/useCurrentUserDataVisibility';
import type {GroupState} from '@hooks/useGroup';
import useGroupFeed from '@hooks/useGroupFeed';
import useGroupMonths from '@hooks/useGroupMonths';
import useGroupSessionsEnabled from '@hooks/useGroupSessionsEnabled';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {isBlocked} from '@libs/BlockUtils';
import {countNonFriendsInGroup, getGroupSessions} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import type {SessionFeedItem} from '@libs/SessionFeed';
import ROUTES from '@src/ROUTES';
import type {GroupID} from '@src/types/onyx';
import getGroupMonthContent from './getGroupMonthContent';
import GroupActionButtons from './GroupActionButtons';
import GroupFeedStatus from './GroupFeedStatus';
import GroupMonthSection from './GroupMonthSection';
import GroupPageLine from './GroupPageLine';
import GroupPageSkeleton from './GroupPageSkeleton';
import GroupPeople from './GroupPeople';
import GroupSessions from './GroupSessions';

/** How often "now" moves on, for the days on the cards. */
const CLOCK_INTERVAL = 60 * 1000;

/** Older sessions are asked for this far from the end, in screens. */
const END_REACHED_THRESHOLD = 0.8;

/** Cards never push what's being read up or down, as on Home. */
const MAINTAIN_VISIBLE_CONTENT_POSITION = {disabled: true};

type GroupPageProps = {
  groupID: GroupID;

  /** The group as its screen read it: loaded, or on its way */
  state: GroupState;
};

/**
 * Everything on a group's page (docs/groups.md, 4.3), as one list that scrolls:
 * the feed's cards, with all that stands above them as the header.
 *
 * The parts load on their own. The feed waits for the month, which is above it,
 * so nothing is pushed down once there's something to read.
 */
function GroupPage({groupID, state}: GroupPageProps) {
  const {group, listItem, userID, permissions, isOffline, refresh} = state;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const areSessionsEnabled = useGroupSessionsEnabled();
  const userDataList = useUserData();
  const dataVisibility = useCurrentUserDataVisibility();
  const {friends, blocked} = useCurrentUserData();
  const monthsState = useGroupMonths(groupID);
  const feed = useGroupFeed(groupID);
  const listRef = useRef<FlashListRef<SessionFeedItem>>(null);

  // One "now" for every card, so the days agree across the list.
  const [now, setNow] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      setNow(Date.now());
      const clock = setInterval(() => setNow(Date.now()), CLOCK_INTERVAL);
      return () => clearInterval(clock);
    }, []),
  );

  const [isPulling, setIsPulling] = useState(false);
  const onPull = () => {
    setIsPulling(true);
    setNow(Date.now());
    Promise.all([refresh(), monthsState.refresh(), feed.refresh()]).finally(
      () => setIsPulling(false),
    );
  };

  const [menuItem, setMenuItem] = useState<SessionFeedItem>();
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const openMenu = useCallback((item: SessionFeedItem) => {
    setMenuItem(item);
    setIsMenuVisible(true);
  }, []);

  const renderItem = useCallback(
    ({item}: ListRenderItemInfo<SessionFeedItem>) => {
      const owner = userDataList?.[item.ownerID];
      return (
        <View style={styles.ph4}>
          <SessionFeedCard
            item={item}
            profile={owner?.profile}
            preferences={owner?.preferences}
            now={now}
            onOpen={openFeedSession}
            onOpenProfile={openFeedProfile}
            onOpenMenu={openMenu}
          />
        </View>
      );
    },
    [userDataList, now, openMenu, styles.ph4],
  );

  const monthContent = getGroupMonthContent(
    monthsState,
    dataVisibility?.hide_from_all === true,
  );
  const isFeedReady = feed.isEnabled && monthContent !== 'loading';
  const items = isFeedReady ? feed.items : undefined;
  const hasCards = !!items && items.length > 0;
  const nonFriendCount = countNonFriendsInGroup(group, userID, friends);

  const sessions = getGroupSessions(group).filter(
    session => !isBlocked(blocked, session.host_id),
  );
  const isSessionExpected = areSessionsEnabled && !!listItem?.has_session;

  const renderBody = () => {
    if (!group) {
      return <GroupPageSkeleton hasSession={isSessionExpected} />;
    }
    return (
      <>
        {areSessionsEnabled ? (
          <GroupSessions
            groupID={groupID}
            group={group}
            userID={userID}
            isOffline={isOffline}
            onFailed={() => {
              refresh();
            }}
          />
        ) : null}
        <GroupActionButtons
          groupID={groupID}
          canInvite={permissions.canInvite}
          isOffline={isOffline}
          hasSessionOn={sessions.length > 0}
          isInSession={sessions.some(session => !!session.is_member)}
          isAlone={Object.keys(group.members).length < 2}
        />
        <GroupMonthSection
          groupID={groupID}
          group={group}
          userID={userID}
          isOffline={isOffline}
          monthsState={monthsState}
          content={monthContent}
        />
        {nonFriendCount > 0 && (
          <GroupPageLine
            text={translate('groups.page.nonFriends', {count: nonFriendCount})}
            icon={KirokuIcons.Info}
            onPress={() =>
              Navigation.navigate(ROUTES.GROUP_MEMBERS.getRoute(groupID))
            }
            testID="group-non-friends"
          />
        )}
        {feed.isEnabled ? (
          <View style={styles.pt2} testID="group-feed-heading">
            <FriendListSectionHeader
              title={translate('groups.page.sessions')}
            />
            {!hasCards && (
              <GroupFeedStatus
                feed={feed}
                isReady={isFeedReady}
                isOffline={isOffline}
              />
            )}
          </View>
        ) : null}
      </>
    );
  };

  return (
    <>
      <FlashList
        ref={listRef}
        data={items}
        renderItem={renderItem}
        keyExtractor={getFeedItemKey}
        getItemType={getFeedCardType}
        ListHeaderComponent={
          <View>
            <GroupPeople
              groupID={groupID}
              group={group}
              name={group?.name ?? listItem?.name}
              icon={group?.icon ?? listItem?.icon}
              userID={userID}
            />
            {renderBody()}
          </View>
        }
        ListFooterComponent={
          hasCards ? (
            <SessionFeedFooter
              isLoadingMore={feed.isLoadingMore}
              hasMore={feed.hasMore}
              endText={translate('groups.page.sessionsEnd')}
              onBackToTop={() =>
                listRef.current?.scrollToOffset({offset: 0, animated: true})
              }
            />
          ) : null
        }
        onEndReached={hasCards ? feed.loadMore : undefined}
        onEndReachedThreshold={END_REACHED_THRESHOLD}
        refreshing={isPulling}
        onRefresh={onPull}
        maintainVisibleContentPosition={MAINTAIN_VISIBLE_CONTENT_POSITION}
        contentContainerStyle={styles.pb5}
        showsVerticalScrollIndicator={false}
        testID="group-page"
      />
      {!!menuItem && (
        <SessionFeedMenu
          item={menuItem}
          profile={userDataList?.[menuItem.ownerID]?.profile}
          preferences={userDataList?.[menuItem.ownerID]?.preferences}
          isVisible={isMenuVisible}
          onClose={() => setIsMenuVisible(false)}
        />
      )}
    </>
  );
}

GroupPage.displayName = 'GroupPage';

export default GroupPage;
