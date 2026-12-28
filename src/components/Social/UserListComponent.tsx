import {useIsFocused} from '@react-navigation/native';
import {
  calculateAllUsersPriority,
  orderUsersByPriority,
} from '@libs/algorithms/DisplayPriority';
import type {DrinksToUnits, ProfileList, UserStatusList} from '@src/types/onyx';
import type {UserArray, UserID} from '@src/types/onyx/OnyxCommon';
import React, {useState} from 'react';
import type {ListRenderItemInfo} from 'react-native';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';
import useThemeStyles from '@hooks/useThemeStyles';
import {View} from 'react-native';
import FlatList from '@components/FlatList';
import {PressableWithFeedback} from '@components/Pressable';
import HandoverContent from '@components/SkeletonHandover/HandoverContent';
import HandoverSkeleton from '@components/SkeletonHandover/HandoverSkeleton';
import useSkeletonHandover from '@components/SkeletonHandover/useSkeletonHandover';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useFriendsOpenRows, {FIRST_SCREEN_ROWS} from '@hooks/useFriendsOpenRows';
import useLocalize from '@hooks/useLocalize';
import {moveToFront, splitLiveFriends} from '@libs/FriendListUtils';
import {getSessionInviteName} from '@libs/SessionInviteUtils';
import type {PendingSessionInvite} from '@libs/SessionInviteUtils';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import FriendListSectionHeader from './FriendListSectionHeader';
import FriendOfflineFeedback from './FriendOfflineFeedback';
import FriendListSkeleton from './FriendListSkeleton';
import UserOverview from './UserOverview';

/** Upper bound on cold-load placeholder rows: enough to fill a tall phone
 *  screen; anything below the fold would render (and animate) unseen. */
const MAX_SKELETON_ROWS = 10;

/**
 * Lays the current users out in a visit's frozen order: users still present
 * keep their place, users that joined since are appended in the order they
 * come, and users that left drop out.
 */
function applyFrozenOrder(frozenOrder: UserArray, users: UserArray): UserArray {
  const current = new Set(users);
  const known = new Set(frozenOrder);
  return [
    ...frozenOrder.filter(userID => current.has(userID)),
    ...users.filter(userID => !known.has(userID)),
  ];
}

/**
 * One row of the list: a section heading, a friend, the search field that
 * stands in for the "Friends" heading, or the line saying a search found
 * nobody. Keys are stable, so the search field keeps its focus while the
 * friends under it change.
 */
type FriendListItem =
  | {type: 'liveHeader'; key: string; count: number}
  | {type: 'friendsHeader'; key: string; count: number}
  | {type: 'search'; key: string}
  | {type: 'noResults'; key: string}
  | {type: 'user'; key: string; userID: UserID; userIndex: number};

type UserListProps = {
  fullUserArray: UserArray;
  initialLoadSize: number;
  /** Profile map for the users, supplied by the parent's single
   *  [[useFriendsData]] instance (read back from Onyx). */
  profileList: ProfileList;
  /** Status map for the users, supplied by the same hook. */
  userStatusList: UserStatusList;
  /** Each friend's own drink-to-unit factors, where they are known. A live
   *  row counts its session with them. */
  drinksToUnitsList?: Record<UserID, DrinksToUnits>;
  emptyListComponent?: React.JSX.Element;
  userSubset?: UserArray;
  orderUsers?: boolean;
  isLoading?: boolean;
  /** Rendered above the first section and scrolls with the list. */
  listHeaderComponent?: React.JSX.Element;
  /** Rendered after the last friend and scrolls with the list. */
  listFooterComponent?: React.JSX.Element;
  /** The open search field. It takes the place of the "Friends" heading and
   *  `userSubset` then narrows that section only. */
  searchComponent?: React.JSX.Element;
  /** Shown under the search field when it matches nobody. */
  noResultsComponent?: React.JSX.Element;
  /** Puts a magnifier on the "Friends" heading that calls this. */
  onSearchPress?: () => void;
  /** Pending shared-session invites by the friend who sent them. That
   *  friend's row leads its section and carries a Join button. */
  invitesByInviter?: Record<UserID, PendingSessionInvite>;
};

/**
 * Renders the Friends tab's one list: friends in a live session under
 * "Drinking now" (only while someone is), then everyone else under "Friends",
 * windowed and in display-priority order.
 *
 * Who is in which section follows the statuses as they are, so the "Drinking
 * now" heading is never wrong; inside each section the visit's order holds.
 *
 * The priority order is computed once per visit: when the screen is focused
 * and the first statuses are there, from whatever is in Onyx at that moment.
 * It then holds while the screen stays focused. A background refresh landing
 * under the reader updates names, avatars and statuses in place without
 * moving anyone; a new friend is appended, a removed or blocked one drops
 * out, and search results keep the same order. The next focus sorts again.
 *
 * Data-fetching lives in the parent's [[useFriendsData]] hook (one combined
 * profile+status batch read, cached in Onyx); this component is now pure
 * presentation. Pagination is render-only — `onEndReached` just widens the
 * rendered window over the already-loaded array, so scrolling never triggers a
 * network request (this removed the old per-slice profile re-fetch + race).
 *
 * @param fullUserArray - The full set of user IDs (drives priority ordering).
 * @param initialLoadSize - How many users to render initially / per page.
 * @param profileList - Profile data for the users, keyed by user ID.
 * @param userStatusList - Presence/status data for the users, keyed by user ID.
 * @param userSubset - An optional subset (e.g. search results) to render.
 * @param orderUsers - If true, order the users by display priority, frozen
 *   per visit.
 * @param isLoading - Cold-load gate from the parent; shows skeleton rows.
 *   Never set once the list has data, so the list never blanks out.
 */
function UserListComponent({
  fullUserArray,
  initialLoadSize,
  profileList,
  userStatusList,
  drinksToUnitsList,
  emptyListComponent,
  userSubset,
  orderUsers,
  isLoading,
  listHeaderComponent,
  listFooterComponent,
  searchComponent,
  noResultsComponent,
  onSearchPress,
  invitesByInviter,
}: UserListProps) {
  const styles = useThemeStyles();
  const userData = useCurrentUserData();
  const {translate} = useLocalize();
  const [currentLoadSize, setCurrentLoadSize] =
    useState<number>(initialLoadSize);

  // This visit's priority order, `null` until it is taken. Adjusted during
  // render (React's pattern for state that follows props) so a new visit never
  // paints a frame in the previous visit's order.
  const isFocused = useIsFocused();
  const [wasFocused, setWasFocused] = useState(isFocused);
  const [frozenOrder, setFrozenOrder] = useState<UserArray | null>(null);
  if (isFocused !== wasFocused) {
    setWasFocused(isFocused);
    if (isFocused) {
      // A new visit sorts again. Leaving keeps the order, so the list doesn't
      // reshuffle under a screen sliding over it.
      setFrozenOrder(null);
    }
  }
  // Take the order once there is something to order by: with a saved list
  // that is at once, otherwise when the first read lands. Rows painted before
  // any status is known (profiles another screen saved, or a read that
  // outlasted the skeleton wait) keep sorting live meanwhile; with no statuses
  // that order is stable, and freezing it would fix a meaningless order for
  // the whole visit.
  const hasStatuses = fullUserArray.some(
    userID => !isEmptyObject(userStatusList[userID]),
  );
  if (
    orderUsers &&
    isFocused &&
    !isLoading &&
    hasStatuses &&
    frozenOrder === null
  ) {
    setFrozenOrder(
      orderUsersByPriority(
        fullUserArray,
        calculateAllUsersPriority(fullUserArray, userStatusList),
      ),
    );
  }

  // Order by priority (active/recent sessions first). Render-only: all
  // profile/status data is already in Onyx, so this never fetches.
  let orderedUsers = fullUserArray;
  if (orderUsers) {
    orderedUsers = frozenOrder
      ? applyFrozenOrder(frozenOrder, fullUserArray)
      : orderUsersByPriority(
          fullUserArray,
          calculateAllUsersPriority(fullUserArray, userStatusList),
        );
  }
  // No profile means the server evicted everything (block, ban, or a deleted
  // account): there's nothing to show, so the friend has no row and is not
  // counted in a heading.
  const visibleUsers = orderedUsers.filter(
    userID => !isEmptyObject(profileList[userID]),
  );
  // A friend whose invite is waiting leads their section: theirs is the one
  // row with something to answer.
  const inviterIDs = new Set(Object.keys(invitesByInviter ?? {}));
  const sections = splitLiveFriends(
    moveToFront(visibleUsers, inviterIDs),
    userStatusList,
  );
  // A search narrows the "Friends" section only; who is drinking now stays.
  const subset = userSubset ? new Set(userSubset) : null;
  const restUsers = subset
    ? sections.rest.filter(userID => subset.has(userID))
    : sections.rest;
  const orderedArray = [...sections.live, ...restUsers];
  const displayUserArray = orderedArray.slice(0, currentLoadSize);
  const displayedLive = displayUserArray.slice(0, sections.live.length);
  const displayedRest = displayUserArray.slice(sections.live.length);
  const {phase, onFaded} = useSkeletonHandover(!!isLoading);
  const {settleAvatar} = useFriendsOpenRows({
    isLoading: !!isLoading,
    displayedUserIDs: displayUserArray,
    profileList,
    totalUsers: fullUserArray.length,
  });

  const toUserItem = (userID: UserID, userIndex: number): FriendListItem => ({
    type: 'user',
    key: userID,
    userID,
    userIndex,
  });
  const items: FriendListItem[] = [];
  if (sections.live.length > 0) {
    items.push({
      type: 'liveHeader',
      key: 'live-header',
      count: sections.live.length,
    });
    items.push(...displayedLive.map(toUserItem));
  }
  if (searchComponent) {
    items.push({type: 'search', key: 'friends-search'});
    // "Nobody found" only when that is true: a search that matches a friend
    // in the live section above has found them, even with nothing under it.
    const matchesLiveFriend =
      !!subset && sections.live.some(userID => subset.has(userID));
    if (restUsers.length === 0 && !matchesLiveFriend) {
      items.push({type: 'noResults', key: 'friends-no-results'});
    }
  } else if (sections.rest.length > 0) {
    items.push({
      type: 'friendsHeader',
      key: 'friends-header',
      count: sections.rest.length,
    });
  }
  items.push(
    ...displayedRest.map((userID, index) =>
      toUserItem(userID, displayedLive.length + index),
    ),
  );

  const loadMoreUsers = () => {
    const newLoadSize = Math.min(
      currentLoadSize + initialLoadSize,
      orderedArray.length,
    );
    if (newLoadSize <= currentLoadSize) {
      return; // No more users to render
    }
    setCurrentLoadSize(newLoadSize);
  };

  const navigateToProfile = (userID: string): void => {
    Navigation.navigate(ROUTES.PROFILE.getRoute(userID));
  };

  const renderRow = (item: FriendListItem) => {
    if (item.type === 'liveHeader') {
      return (
        <FriendListSectionHeader
          title={translate('friendListScreen.drinkingNow', {count: item.count})}
        />
      );
    }
    if (item.type === 'friendsHeader') {
      return (
        <FriendListSectionHeader
          title={translate('friendListScreen.friendsCount', {
            count: item.count,
          })}
          onSearchPress={onSearchPress}
        />
      );
    }
    if (item.type === 'search') {
      return searchComponent ?? null;
    }
    if (item.type === 'noResults') {
      return noResultsComponent ?? null;
    }

    const {userID, userIndex} = item;
    const profileData = profileList[userID] ?? {};
    const userStatusData = userStatusList[userID] ?? {};
    // Profile present but status evicted → the friend hid their drinking data
    // (`hide_from_all` / `hidden_from`). Still list them by name + avatar; the
    // `isPrivate` branch in UserOverview shows a neutral marker instead of any
    // activity info.
    const isPrivate = isEmptyObject(userStatusData);
    const invite = invitesByInviter?.[userID];

    return (
      <FriendOfflineFeedback userID={userID}>
        <PressableWithFeedback
          accessibilityLabel={`${userIndex}-user-button`}
          // A row with a Join button is two things to act on. Left as one
          // accessible element it would hide the button from a screen reader.
          accessible={!invite}
          onPress={() => navigateToProfile(userID)}>
          <UserOverview
            userID={userID}
            profileData={profileData}
            userStatusData={userStatusData}
            drinksToUnits={drinksToUnitsList?.[userID]}
            timezone={userData?.timezone}
            isPrivate={isPrivate}
            onAvatarSettled={
              userIndex < FIRST_SCREEN_ROWS ? settleAvatar : undefined
            }
            inviteSessionName={
              invite
                ? getSessionInviteName(invite, userData?.timezone?.selected)
                : undefined
            }
            onJoinPress={
              invite
                ? () =>
                    Navigation.navigate(
                      ROUTES.SHARED_SESSION_INVITE_ACCEPT.getRoute(
                        invite.sessionId,
                      ),
                    )
                : undefined
            }
          />
        </PressableWithFeedback>
      </FriendOfflineFeedback>
    );
  };

  const renderItem = ({item}: ListRenderItemInfo<FriendListItem>) => (
    <HandoverContent phase={phase}>{renderRow(item)}</HandoverContent>
  );

  // Cold load with nothing saved: hold row-shaped skeletons until the first
  // read lands. One skeleton per known friend, bounded to a screenful, under
  // the heading that a list with anyone in it opens with.
  const skeletonCount = Math.min(
    Math.max(fullUserArray.length, 1),
    initialLoadSize,
    MAX_SKELETON_ROWS,
  );

  return (
    <FlatList
      accessibilityLabel={
        isLoading ? undefined : translate('friendListScreen.userList')
      }
      data={isLoading ? [] : items}
      renderItem={renderItem}
      keyExtractor={item => item.key}
      style={[]}
      keyboardShouldPersistTaps="always"
      // `flexGrow` lets a centered empty state (NoFriendInfo) fill the
      // viewport instead of collapsing against the top of the list.
      contentContainerStyle={[styles.pt1, styles.flexGrow1]}
      onEndReached={loadMoreUsers}
      onEndReachedThreshold={0.75}
      ListHeaderComponent={
        <>
          {listHeaderComponent}
          {/* Ends where the first row starts, so the skeleton that fades out
              over the rows hangs from here. */}
          <View>
            {phase !== 'done' && (
              <HandoverSkeleton
                phase={phase}
                onFaded={onFaded}
                testID="friend-list-skeleton">
                <FriendListSkeleton rowCount={skeletonCount} />
              </HandoverSkeleton>
            )}
          </View>
        </>
      }
      // Above the rows, for that skeleton.
      ListHeaderComponentStyle={styles.zIndex1}
      ListFooterComponent={
        isLoading || !listFooterComponent ? undefined : (
          <HandoverContent phase={phase}>{listFooterComponent}</HandoverContent>
        )
      }
      ListEmptyComponent={
        isLoading || !emptyListComponent ? undefined : (
          <HandoverContent phase={phase} style={styles.flexGrow1}>
            {emptyListComponent}
          </HandoverContent>
        )
      }
    />
  );
}

export default UserListComponent;
