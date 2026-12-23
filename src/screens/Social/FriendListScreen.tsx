import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Button from '@components/Button';
import FirstGroupEntry from '@components/Groups/FirstGroupEntry';
import FriendsTabGroups from '@components/Groups/FriendsTabGroups';
import JoinSessionEntry from '@components/SharedSession/JoinSessionEntry';
import FriendRequestsRow from '@components/Social/FriendRequestsRow';
import SearchWindow from '@components/Social/SearchWindow';
import type {UserIDToNicknameMapping} from '@src/types/various/Search';
import React, {useCallback, useState} from 'react';
import {objKeys} from '@libs/DataHandling';
import {getNicknameMapping, searchArrayByText} from '@libs/Search';
import {filterBlockedUsers} from '@libs/BlockUtils';
import useCurrentUserData from '@hooks/useCurrentUserData';
import type {UserArray} from '@src/types/onyx/OnyxCommon';
import Text from '@components/Text';
import * as ErrorUtils from '@libs/ErrorUtils';
import UserListComponent from '@components/Social/UserListComponent';
import useFriendsData from '@hooks/useFriendsData';
import useLiveFriendPreferences from '@hooks/useLiveFriendPreferences';
import NoFriendInfo from '@components/Social/NoFriendInfo';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import useNetwork from '@hooks/useNetwork';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import {getInvitesByInviter} from '@libs/FriendListUtils';
import {getPendingSessionInvites} from '@libs/SessionInviteUtils';
import CONST from '@src/CONST';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import ONYXKEYS from '@src/ONYXKEYS';
import ERRORS from '@src/ERRORS';

/**
 * The Friends tab's content: one scrolling list under the screen's header.
 * A row for waiting friend requests, the user's groups and the invites to
 * them, friends in a live session, then everyone else. Quiet lines end it: the
 * way to type a session code, and to a first group. Search shows only once the
 * list is long enough to need it.
 */
function FriendListScreen() {
  const userData = useCurrentUserData();
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const {isOffline} = useNetwork();
  const [isLoadingApp] = useOnyx(ONYXKEYS.IS_LOADING_APP);
  const isSharedSessionsEnabled = useSharedSessionsEnabled();
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  // Derive the friend set straight from the signed-in user's own record. Doing
  // this at render time (rather than copying it into state via a useEffect)
  // keeps the list, its empty/loading gates, and the record in lockstep: a
  // useEffect copy lags `userData` by a render, and that one-frame gap is part
  // of the window where a "No friends" flash slips through on a cold load.
  // Left unmemoized on purpose — the React Compiler handles it (CLEAN-REACT-0).
  const friends = filterBlockedUsers(
    objKeys(userData?.friends),
    userData?.blocked,
  );
  const userHasFriends = friends.length > 0;

  const {
    profileList,
    userStatusList,
    drinksToUnitsList,
    isLoading: isLoadingFriends,
  } = useFriendsData(friends);
  // A live row counts its session in the friend's own units.
  useLiveFriendPreferences(friends, userStatusList);

  // `null` means no active search; otherwise the narrowed subset to display.
  const [searchResults, setSearchResults] = useState<UserArray | null>(null);

  // Stay in the cold-load state until BOTH the OpenApp bootstrap has settled
  // (`IS_LOADING_APP === false`, set in app/open's finallyData) AND the
  // signed-in user's own record has hydrated into `USER_DATA_LIST`. The
  // bootstrap flag alone is insufficient: it is a tiny merge that can commit a
  // beat before the large user record lands (the two commit independently
  // inside one Onyx batch), and in that gap an already-friended user would
  // momentarily read as having no friends. `IS_LOADING_APP` stays `true` while
  // offline (its finallyData is deferred), so once nothing is cached and we are
  // offline, surface an offline notice rather than spinning forever or falsely
  // claiming the user has no friends.
  const isUserRecordLoaded = !isEmptyObject(userData);
  const isBootstrapPending =
    (isLoadingApp !== false || !isUserRecordLoaded) && !userHasFriends;
  const isInitialFriendsLoad = isBootstrapPending && !isOffline;
  const isFriendsUnavailableOffline = isBootstrapPending && isOffline;
  const isListShown = userHasFriends && !isLoadingFriends;

  // No `finally` here: the React Compiler can't lower one, and it skips the
  // whole component when it meets it. The search is synchronous, so there is
  // no in-between state to show or to clear afterwards.
  const localSearch = useCallback(
    (searchText: string): void => {
      if (!searchText) {
        // No search: show the live list. The search box runs an empty search
        // on mount, and keeping its result would pin the list to the friends
        // known at that moment, hiding anyone added later in the visit.
        setSearchResults(null);
        return;
      }
      try {
        const searchMapping: UserIDToNicknameMapping = getNicknameMapping(
          profileList,
          'display_name',
        );
        const relevantResults = searchArrayByText(
          friends,
          searchText,
          searchMapping,
        );
        setSearchResults(relevantResults); // Hide irrelevant
      } catch (error) {
        ErrorUtils.raiseAppError(ERRORS.DATABASE.SEARCH_FAILED, error);
      }
    },
    [friends, profileList],
  );

  const resetSearch = () => {
    setSearchResults(null);
  };

  const closeSearch = () => {
    setSearchResults(null);
    setIsSearchOpen(false);
  };

  // A short list needs no search: half of the people who log have two friends
  // or fewer. From the threshold up, a magnifier on the "Friends" heading
  // opens the field in that heading's place.
  const canSearch = friends.length >= CONST.FRIEND_LIST_SEARCH_MIN_FRIENDS;
  // A list that shrinks under the threshold while the field is open loses the
  // field and its filter with it, so it can't stay narrowed with no way out.
  const isSearchShown = isSearchOpen && canSearch;
  const friendsToDisplay = isSearchShown ? (searchResults ?? friends) : friends;

  // A friend who invited the reader to their live session gets a Join button
  // on their row. Nothing of it exists while shared sessions are off.
  const invitesByInviter = isSharedSessionsEnabled
    ? getInvitesByInviter(getPendingSessionInvites(userData?.session_invites))
    : undefined;

  // Shown when the list has no row at all. With friends there is always a
  // row, so there is nothing to say here.
  let emptyListComponent: React.JSX.Element | undefined;
  if (isFriendsUnavailableOffline) {
    emptyListComponent = (
      <Text style={styles.noResultsText}>
        {translate('friendListScreen.offlineNoData')}
      </Text>
    );
  } else if (!userHasFriends) {
    emptyListComponent = <NoFriendInfo />;
  }

  return (
    <View style={styles.flex1}>
      <UserListComponent
        fullUserArray={friends}
        initialLoadSize={20}
        profileList={profileList}
        userStatusList={userStatusList}
        drinksToUnitsList={drinksToUnitsList}
        emptyListComponent={emptyListComponent}
        userSubset={friendsToDisplay}
        orderUsers
        isLoading={isLoadingFriends || isInitialFriendsLoad}
        listHeaderComponent={
          <>
            <FriendRequestsRow />
            <FriendsTabGroups isListShown={isListShown} />
          </>
        }
        listFooterComponent={
          <>
            <JoinSessionEntry />
            <FirstGroupEntry />
          </>
        }
        onSearchPress={canSearch ? () => setIsSearchOpen(true) : undefined}
        invitesByInviter={invitesByInviter}
        searchComponent={
          isSearchShown ? (
            <View
              // The open search field sits where the "Friends" heading was, with the
              // field's own gap above it and the list's side padding.
              style={[styles.flexRow, styles.alignItemsCenter, styles.pr2]}>
              <SearchWindow
                windowText={translate('friendListScreen.searchYourFriendList')}
                onSearch={localSearch}
                onResetSearch={resetSearch}
                searchOnTextChange
                autoFocus
                style={[styles.flex1, styles.mt2]}
              />
              <Button
                text={translate('common.cancel')}
                onPress={closeSearch}
                style={styles.bgTransparent}
                textStyles={styles.link}
                testID="friends-close-search"
              />
            </View>
          ) : undefined
        }
        noResultsComponent={
          <Text style={styles.noResultsText}>
            {`${translate('userList.noFriendsFound')}\n\n${translate('userList.tryModifyingSearch')}`}
          </Text>
        }
      />
    </View>
  );
}
export default FriendListScreen;
