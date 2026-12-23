import React, {useState} from 'react';
import type {ListRenderItemInfo} from 'react-native';
import {View} from 'react-native';
import Button from '@components/Button';
import FixedFooter from '@components/FixedFooter';
import FlatList from '@components/FlatList';
import FriendPickerRow from '@components/Social/FriendPickerRow';
import NoFriendInfo from '@components/Social/NoFriendInfo';
import SearchWindow from '@components/Social/SearchWindow';
import UserOverviewSkeleton from '@components/Social/UserOverviewSkeleton';
import Text from '@components/Text';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useFriendsData from '@hooks/useFriendsData';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useThemeStyles from '@hooks/useThemeStyles';
import {
  calculateAllUsersPriority,
  orderUsersByPriority,
} from '@libs/algorithms/DisplayPriority';
import {filterBlockedUsers} from '@libs/BlockUtils';
import {objKeys} from '@libs/DataHandling';
import getGroupErrorTextPath from '@libs/GroupErrorText';
import {
  getGroupInviteRowStatus,
  getRemainingGroupSlots,
} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import {getNicknameMapping, searchArrayByText} from '@libs/Search';
import {
  summarizeInviteOutcomes,
  toggleInviteSelection,
} from '@libs/SessionInviteUtils';
import {getGroupErrorKind} from '@userActions/Group';
import type {GroupErrorKind} from '@userActions/Group';
import {inviteToGroup} from '@userActions/GroupMembership';
import ROUTES from '@src/ROUTES';
import type {Group, GroupID, SessionInviteOutcome} from '@src/types/onyx';
import type {UserArray, UserID} from '@src/types/onyx/OnyxCommon';

/** Rows rendered per page of the list, as on the friend list. */
const PAGE_SIZE = 20;

/** Placeholder rows while the friends load: enough to fill a phone screen. */
const MAX_SKELETON_ROWS = 10;

const STATUS_TEXT_PATHS = {
  member: 'groups.inviteFriends.inGroup',
  invited: 'groups.inviteFriends.invited',
  invited_now: 'groups.inviteFriends.invited',
  already_invited: 'groups.inviteFriends.alreadyInvited',
  unable: 'groups.inviteFriends.unable',
} as const;

type GroupFriendsToInviteProps = {
  groupID: GroupID;
  group: Group;
};

/**
 * Pick friends and invite them to the group (docs/groups.md, 4.4): the picker of
 * a shared session, for a group. Friends who are in it or invited already are
 * shown as such, and after sending each friend shows what came of it.
 */
function GroupFriendsToInvite({groupID, group}: GroupFriendsToInviteProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const userData = useCurrentUserData();
  const friends = filterBlockedUsers(
    objKeys(userData?.friends),
    userData?.blocked,
  );
  const {profileList, userStatusList, isLoading} = useFriendsData(friends);

  const [searchResults, setSearchResults] = useState<UserArray | null>(null);
  const [selected, setSelected] = useState<UserID[]>([]);
  const [outcomes, setOutcomes] = useState<
    Record<UserID, SessionInviteOutcome>
  >({});
  const [sentCount, setSentCount] = useState<number | null>(null);
  const [errorKind, setErrorKind] = useState<GroupErrorKind | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [loadSize, setLoadSize] = useState(PAGE_SIZE);

  const remainingSlots = getRemainingGroupSlots(group);
  const getStatus = (userID: UserID) =>
    getGroupInviteRowStatus(group, userID, outcomes[userID]);
  // Someone picked a moment ago may have been invited by another member since.
  const sendable = selected.filter(
    userID => getStatus(userID) === 'selectable',
  );
  const isAtLimit = sendable.length >= remainingSlots;

  const orderedFriends = orderUsersByPriority(
    searchResults ?? friends,
    calculateAllUsersPriority(friends, userStatusList),
  ).filter(userID => !!profileList[userID]?.display_name);

  const onSearch = (searchText: string) => {
    setSearchResults(
      searchArrayByText(
        friends,
        searchText,
        getNicknameMapping(profileList, 'display_name'),
      ),
    );
  };

  const onToggle = (userID: UserID) => {
    setErrorKind(null);
    setSentCount(null);
    setSelected(current =>
      toggleInviteSelection(
        current.filter(id => getStatus(id) === 'selectable'),
        userID,
        remainingSlots,
      ),
    );
  };

  const send = () => {
    if (isSending || sendable.length === 0) {
      return;
    }
    const sent = sendable;
    setIsSending(true);
    setErrorKind(null);
    setSentCount(null);
    inviteToGroup(groupID, sent)
      .then(result => {
        setOutcomes(current => ({...current, ...result}));
        // Friends ticked while the send was on its way stay ticked.
        setSelected(current => current.filter(id => !sent.includes(id)));
        setSentCount(summarizeInviteOutcomes(result).invited);
      })
      .catch((error: unknown) => setErrorKind(getGroupErrorKind(error)))
      .finally(() => setIsSending(false));
  };

  const isDone = sendable.length === 0 && sentCount !== null;

  const getFooterMessage = (): string | undefined => {
    if (errorKind) {
      return translate(
        getGroupErrorTextPath(errorKind, 'groups.inviteFriends.couldNotSend'),
      );
    }
    if (sentCount) {
      return translate('sharedSessionInvites.picker.sent', {count: sentCount});
    }
    if (remainingSlots === 0) {
      return translate('groups.inviteFriends.full');
    }
    return isAtLimit
      ? translate('groups.inviteFriends.roomLeft', {count: remainingSlots})
      : undefined;
  };
  const footerMessage = getFooterMessage();

  const renderItem = ({item: userID}: ListRenderItemInfo<UserID>) => {
    const profile = profileList[userID];
    if (!profile) {
      return null;
    }
    const status = getStatus(userID);
    return (
      <FriendPickerRow
        userID={userID}
        profile={profile}
        statusText={
          status === 'selectable'
            ? undefined
            : translate(STATUS_TEXT_PATHS[status])
        }
        isStatusNew={status === 'invited_now'}
        isSelected={sendable.includes(userID)}
        isAtLimit={isAtLimit}
        selectLabel={translate('sharedSessionInvites.picker.select', {
          displayName: profile.display_name,
        })}
        onToggle={onToggle}
        testIDPrefix="group-invite-friend"
      />
    );
  };

  const renderList = () => {
    if (isLoading) {
      const skeletonCount = Math.min(
        Math.max(friends.length, 1),
        MAX_SKELETON_ROWS,
      );
      return (
        <View
          style={[styles.flex1, styles.pt1]}
          accessibilityLabel={translate('groups.loading')}
          testID="group-invite-friends-loading">
          {Array.from({length: skeletonCount}, (_, index) => (
            // Static placeholder list: index keys are stable here.
            // eslint-disable-next-line react/no-array-index-key
            <UserOverviewSkeleton key={`invite-friend-skeleton-${index}`} />
          ))}
        </View>
      );
    }
    return (
      <FlatList
        accessibilityLabel={translate('sharedSessionInvites.picker.friendList')}
        data={orderedFriends.slice(0, loadSize)}
        renderItem={renderItem}
        keyExtractor={userID => userID}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={[styles.pt1, styles.flexGrow1]}
        onEndReached={() =>
          setLoadSize(size =>
            Math.min(size + PAGE_SIZE, Math.max(orderedFriends.length, size)),
          )
        }
        onEndReachedThreshold={0.75}
        testID="group-invite-friends-list"
        ListEmptyComponent={
          friends.length === 0 ? (
            <NoFriendInfo />
          ) : (
            <Text style={styles.noResultsText}>
              {`${translate('userList.noFriendsFound')}\n\n${translate('userList.tryModifyingSearch')}`}
            </Text>
          )
        }
      />
    );
  };

  return (
    <>
      {friends.length > 0 && (
        <SearchWindow
          windowText={translate('sharedSessionInvites.picker.search')}
          onSearch={onSearch}
          onResetSearch={() => setSearchResults(null)}
          searchOnTextChange
        />
      )}
      <View style={styles.flex1}>{renderList()}</View>
      {friends.length > 0 && (
        <FixedFooter style={styles.pt3}>
          {!!footerMessage && (
            <Text
              accessibilityRole={errorKind ? 'alert' : undefined}
              style={[
                styles.groupRowDetail,
                styles.textAlignCenter,
                styles.mb3,
                !!errorKind && styles.textDanger,
              ]}
              testID="group-invite-friends-message">
              {footerMessage}
            </Text>
          )}
          <Button
            success
            large
            text={
              isDone
                ? translate('sharedSessionInvites.picker.done')
                : translate('sharedSessionInvites.picker.send', {
                    friendCount: sendable.length,
                  })
            }
            onPress={
              isDone
                ? () => Navigation.goBack(ROUTES.GROUP.getRoute(groupID))
                : send
            }
            isLoading={isSending}
            isDisabled={!isDone && (sendable.length === 0 || isOffline)}
            testID="group-invite-friends-send"
          />
        </FixedFooter>
      )}
    </>
  );
}

GroupFriendsToInvite.displayName = 'GroupFriendsToInvite';

export default GroupFriendsToInvite;
