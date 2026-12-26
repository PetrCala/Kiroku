import type {StackScreenProps} from '@react-navigation/stack';
import React, {useState} from 'react';
import type {ListRenderItemInfo} from 'react-native';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import Button from '@components/Button';
import FixedFooter from '@components/FixedFooter';
import FlatList from '@components/FlatList';
import getGroupChips from '@components/Groups/getGroupChips';
import GroupChips from '@components/Groups/GroupChips';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import FriendPickerRow from '@components/Social/FriendPickerRow';
import NoFriendInfo from '@components/Social/NoFriendInfo';
import SearchWindow from '@components/Social/SearchWindow';
import UserOverviewSkeleton from '@components/Social/UserOverviewSkeleton';
import Text from '@components/Text';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useFriendsData from '@hooks/useFriendsData';
import useGroupList from '@hooks/useGroupList';
import useGroupsEnabled from '@hooks/useGroupsEnabled';
import useJoinedSession from '@hooks/useJoinedSession';
import useJoinedSessionsEnabled from '@hooks/useJoinedSessionsEnabled';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useOpenJoinedSession from '@hooks/useOpenJoinedSession';
import useThemeStyles from '@hooks/useThemeStyles';
import {
  calculateAllUsersPriority,
  orderUsersByPriority,
} from '@libs/algorithms/DisplayPriority';
import {filterBlockedUsers} from '@libs/BlockUtils';
import {objKeys} from '@libs/DataHandling';
import getJoinedErrorTextPath from '@libs/JoinedErrorText';
import type {JoinedFailureKind} from '@libs/JoinedErrorText';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import {getNicknameMapping, searchArrayByText} from '@libs/Search';
import {
  getFriendInviteRowStatus,
  getFriendInviteState,
  getRemainingInviteSlots,
  summarizeInviteOutcomes,
  toggleInviteSelection,
} from '@libs/SessionInviteUtils';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import {inviteToJoinedSession} from '@userActions/JoinedSession';
import ONYXKEYS from '@src/ONYXKEYS';
import type SCREENS from '@src/SCREENS';
import type {
  DrinkingSessionId,
  JoinedSessionId,
  SessionInviteOutcome,
} from '@src/types/onyx';
import type {UserArray, UserID} from '@src/types/onyx/OnyxCommon';

type JoinedInviteFriendsScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.JOINED_INVITE_FRIENDS
>;

/** Rows rendered per page of the list, as on the friend list. */
const PAGE_SIZE = 20;

/** Placeholder rows while the friends load: enough to fill a phone screen. */
const MAX_SKELETON_ROWS = 10;

const STATUS_TRANSLATION_KEYS = {
  member: 'joinedSession.invite.withYou',
  invited: 'sharedSessionInvites.picker.invited',
  invited_now: 'sharedSessionInvites.picker.invited',
  already_invited: 'sharedSessionInvites.picker.alreadyInvited',
  unable: 'sharedSessionInvites.picker.unable',
} as const;

type JoinedInviteFriendsPickerProps = {
  sessionId: DrinkingSessionId;

  /** Whether the evening is over, and friends are asked to add theirs */
  isAfterwards: boolean;

  /** The link the session is in, if it's in one */
  joinedID: JoinedSessionId | undefined;
};

/**
 * The friend list with its search, a circle on every friend who can be asked,
 * and one button that sends the lot. Whoever is there or was asked already is
 * marked, and after a send each friend shows what came of it. The first invite
 * makes the link.
 */
function JoinedInviteFriendsPicker({
  sessionId,
  isAfterwards,
  joinedID,
}: JoinedInviteFriendsPickerProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {isOffline} = useNetwork();
  const userData = useCurrentUserData();
  const [linkID, setLinkID] = useState(joinedID);
  const joined = useJoinedSession(joinedID ?? linkID);
  useOpenJoinedSession(joinedID ?? linkID);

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
  const [failure, setFailure] = useState<JoinedFailureKind>();
  const [isSending, setIsSending] = useState(false);
  const [loadSize, setLoadSize] = useState(PAGE_SIZE);

  const remainingSlots = getRemainingInviteSlots(joined);
  const getStatus = (userID: UserID) => {
    // An invite taken back can be sent again, whatever the last send said.
    const outcome =
      joined && !joined.members[userID] && outcomes[userID] !== 'unable'
        ? undefined
        : outcomes[userID];
    return getFriendInviteRowStatus(
      getFriendInviteState(userID, joined),
      outcome,
    );
  };
  // Someone picked a moment ago may have been asked by another person since.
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

  const startOver = () => {
    setFailure(undefined);
    setSentCount(null);
  };

  // The user's groups, to pick everybody from one at once (docs/groups.md, 4.8).
  const areGroupsShown = useGroupsEnabled() && !isLoading;
  const {groups} = useGroupList();
  const groupChips = areGroupsShown
    ? getGroupChips({
        groups,
        friendIDs: friends,
        selected: sendable,
        canSelect: userID =>
          !!profileList[userID]?.display_name &&
          getStatus(userID) === 'selectable',
        limit: remainingSlots,
      })
    : [];
  const onPickGroup = (picked: UserID[]) => {
    startOver();
    setSelected(picked);
  };

  const onToggle = (userID: UserID) => {
    startOver();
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
    startOver();
    inviteToJoinedSession(sessionId, sent).then(result => {
      setIsSending(false);
      if (result.kind !== 'ok') {
        setFailure(result.kind);
        return;
      }
      setLinkID(result.joinedID);
      setOutcomes(current => ({...current, ...result.invites}));
      // Friends ticked while the send was on its way stay ticked.
      setSelected(current => current.filter(id => !sent.includes(id)));
      setSentCount(summarizeInviteOutcomes(result.invites).invited);
    });
  };

  const isDone = sendable.length === 0 && sentCount !== null;

  const getFooterMessage = (): string | undefined => {
    if (failure) {
      return translate(getJoinedErrorTextPath(failure, 'invite'));
    }
    if (remainingSlots === 0) {
      return translate('joinedSession.error.full');
    }
    if (isAtLimit) {
      return translate('joinedSession.invite.roomLeft', {
        count: remainingSlots,
      });
    }
    return sentCount
      ? translate('sharedSessionInvites.picker.sent', {count: sentCount})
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
            : translate(STATUS_TRANSLATION_KEYS[status])
        }
        isStatusNew={status === 'invited_now'}
        isSelected={sendable.includes(userID)}
        isAtLimit={isAtLimit}
        selectLabel={translate('sharedSessionInvites.picker.select', {
          displayName: profile.display_name,
        })}
        onToggle={onToggle}
        testIDPrefix="session-invite-friend"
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
          accessibilityLabel={translate('common.loading')}>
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
        testID="session-invite-friends-list"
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
      {isAfterwards && friends.length > 0 ? (
        <Text
          style={[styles.textLabelSupporting, styles.ph5, styles.pb3]}
          testID="joined-invite-afterwards">
          {translate('joinedSession.invite.afterwardsExplain')}
        </Text>
      ) : null}
      {friends.length > 0 ? (
        <SearchWindow
          windowText={translate('sharedSessionInvites.picker.search')}
          onSearch={onSearch}
          onResetSearch={() => setSearchResults(null)}
          searchOnTextChange
        />
      ) : null}
      <GroupChips chips={groupChips} onPick={onPickGroup} />
      <View style={styles.flex1}>{renderList()}</View>
      {friends.length > 0 ? (
        <FixedFooter style={styles.pt3}>
          {footerMessage ? (
            <Text
              style={[
                styles.textLabelSupporting,
                styles.textAlignCenter,
                styles.mb3,
                !!failure && styles.textDanger,
              ]}
              testID="session-invite-friends-message">
              {footerMessage}
            </Text>
          ) : null}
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
            onPress={isDone ? () => Navigation.goBack() : send}
            isLoading={isSending}
            isDisabled={!isDone && (sendable.length === 0 || isOffline)}
            testID="session-invite-friends-send"
          />
        </FixedFooter>
      ) : null}
    </>
  );
}

/**
 * Picking friends to join sessions with (docs/joined-sessions.md, 4.1 and 4.4):
 * from the invite screen while the user is out, and from the page of a session
 * that is over, to add whoever was there.
 */
function JoinedInviteFriendsScreen({route}: JoinedInviteFriendsScreenProps) {
  const {sessionId} = route.params;
  const {translate} = useLocalize();
  const isEnabled = useJoinedSessionsEnabled();
  const [ongoingSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);
  const storedSession = useCurrentUserDrinkingSessions()?.[sessionId];
  if (!isEnabled) {
    return <NotFoundScreen />;
  }
  const isLive =
    ongoingSession?.id === sessionId || storedSession?.ongoing === true;
  return (
    <ScreenWrapper
      testID={JoinedInviteFriendsScreen.displayName}
      includeSafeAreaPaddingBottom>
      <HeaderWithBackButton
        title={translate(
          isLive
            ? 'sharedSessionInvites.picker.title'
            : 'joinedSession.invite.afterwardsTitle',
        )}
        onBackButtonPress={() => Navigation.goBack()}
      />
      <JoinedInviteFriendsPicker
        sessionId={sessionId}
        isAfterwards={!isLive}
        joinedID={
          storedSession?.joined_id ??
          (ongoingSession?.id === sessionId
            ? ongoingSession.joined_id
            : undefined)
        }
      />
    </ScreenWrapper>
  );
}

JoinedInviteFriendsScreen.displayName = 'JoinedInviteFriendsScreen';

export default JoinedInviteFriendsScreen;
