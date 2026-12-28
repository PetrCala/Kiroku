import React, {useEffect, useState} from 'react';
import type {ListRenderItemInfo} from 'react-native';
import {View} from 'react-native';
import {useOnyx} from 'react-native-onyx';
import type {StackScreenProps} from '@react-navigation/stack';
import Button from '@components/Button';
import FixedFooter from '@components/FixedFooter';
import FlatList from '@components/FlatList';
import getGroupChips from '@components/Groups/getGroupChips';
import GroupChips from '@components/Groups/GroupChips';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import PlusLimitGate from '@components/PlusLimitSheet/PlusLimitGate';
import usePlusLimitSheet from '@components/PlusLimitSheet/usePlusLimitSheet';
import ScreenWrapper from '@components/ScreenWrapper';
import FriendPickerRow from '@components/Social/FriendPickerRow';
import NoFriendInfo from '@components/Social/NoFriendInfo';
import SearchWindow from '@components/Social/SearchWindow';
import UserOverviewSkeleton from '@components/Social/UserOverviewSkeleton';
import Text from '@components/Text';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useFriendsData from '@hooks/useFriendsData';
import useGroupList from '@hooks/useGroupList';
import useGroupSessionsEnabled from '@hooks/useGroupSessionsEnabled';
import useLocalize from '@hooks/useLocalize';
import useNetwork from '@hooks/useNetwork';
import useSharedSessionAccess from '@hooks/useSharedSessionAccess';
import useSharedSessionToLeave from '@hooks/useSharedSessionToLeave';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import useThemeStyles from '@hooks/useThemeStyles';
import {
  calculateAllUsersPriority,
  orderUsersByPriority,
} from '@libs/algorithms/DisplayPriority';
import {filterBlockedUsers} from '@libs/BlockUtils';
import {objKeys} from '@libs/DataHandling';
import Navigation from '@libs/Navigation/Navigation';
import type {DrinkingSessionNavigatorParamList} from '@libs/Navigation/types';
import getPlusLimitRefusal from '@libs/Plus/refusal';
import {getNicknameMapping, searchArrayByText} from '@libs/Search';
import {
  getFriendInviteRowStatus,
  getFriendInviteState,
  getRemainingInviteSlots,
  getSharedSessionInviteErrorKey,
  summarizeInviteOutcomes,
  toggleInviteSelection,
} from '@libs/SessionInviteUtils';
import {isSharedSession, mayInviteToSession} from '@libs/SharedSessionUtils';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import * as SharedSession from '@userActions/SharedSession';
import {
  getJoinErrorKind,
  shareWithFriends,
} from '@userActions/SharedSessionJoin';
import type {JoinErrorKind} from '@userActions/SharedSessionJoin';
import ONYXKEYS from '@src/ONYXKEYS';
import type SCREENS from '@src/SCREENS';
import type {DrinkingSessionId, SessionInviteOutcome} from '@src/types/onyx';
import type {UserArray, UserID} from '@src/types/onyx/OnyxCommon';

type SessionInviteFriendsScreenProps = StackScreenProps<
  DrinkingSessionNavigatorParamList,
  typeof SCREENS.DRINKING_SESSION.INVITE_FRIENDS
>;

/** Rows rendered per page of the list, as on the friend list. */
const PAGE_SIZE = 20;

/** Placeholder rows while the friends load: enough to fill a phone screen. */
const MAX_SKELETON_ROWS = 10;

const STATUS_TRANSLATION_KEYS = {
  member: 'sharedSessionInvites.picker.inSession',
  invited: 'sharedSessionInvites.picker.invited',
  invited_now: 'sharedSessionInvites.picker.invited',
  already_invited: 'sharedSessionInvites.picker.alreadyInvited',
  unable: 'sharedSessionInvites.picker.unable',
} as const;

type SessionInviteFriendsPickerProps = {
  sessionId: string;
};

/**
 * Pick friends and invite them into the live session (RFC §7.2, "Not there
 * yet"): the friend list with its search, a circle on every friend who can be
 * invited, and one button that sends the lot. Friends already in the session
 * or already invited are marked from the session's member list, and after a
 * send each friend shows what came of it. Inviting a session that is still solo
 * shares it; the server does that on its own.
 */
function SessionInviteFriendsPicker({
  sessionId,
}: SessionInviteFriendsPickerProps) {
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const {auth} = useFirebase();
  const uid = auth.currentUser?.uid;
  const {isOffline} = useNetwork();
  const userData = useCurrentUserData();
  const [shared] = useOnyx(`${ONYXKEYS.COLLECTION.SHARED_SESSION}${sessionId}`);
  const [ongoingSession] = useOnyx(ONYXKEYS.ONGOING_SESSION_DATA);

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
  const [errorKind, setErrorKind] = useState<JoinErrorKind | null>(null);
  const [namedSessionId, setNamedSessionId] = useState<DrinkingSessionId>();
  const [isSending, setIsSending] = useState(false);
  const [loadSize, setLoadSize] = useState(PAGE_SIZE);

  // A shared session's member list says who is in it or invited already.
  // Read it when the device holds the session's slice but not the whole
  // document; from then on the server keeps it current.
  const isSessionShared =
    ongoingSession?.id === sessionId && isSharedSession(ongoingSession);
  const hasSharedDocument = !!shared;
  useEffect(() => {
    if (!isSessionShared || hasSharedDocument) {
      return;
    }
    SharedSession.openSharedSession(sessionId);
  }, [isSessionShared, hasSharedDocument, sessionId]);

  // The first invite shares a session that is still solo, and that takes the
  // user out of the shared one they are in now.
  const storedSession = useCurrentUserDrinkingSessions()?.[sessionId];
  const isSolo =
    !shared?.members &&
    !isSessionShared &&
    !isSharedSession(storedSession) &&
    (ongoingSession?.id === sessionId || !!storedSession);
  const sessionToLeave = useSharedSessionToLeave({
    exceptSessionId: sessionId,
    namedSessionId,
    isNeeded: isSolo || (!!namedSessionId && !shared?.members),
  });

  // Until the session is shared there is no member list; its owner is the
  // only one in it and may invite. Without one, someone who has left or was
  // removed may not.
  const {formerStatus} = useSharedSessionAccess(sessionId, undefined);
  const mayInvite =
    !formerStatus && (!shared || mayInviteToSession(shared, uid));
  const remainingSlots = getRemainingInviteSlots(shared);

  const getStatus = (userID: UserID) =>
    getFriendInviteRowStatus(
      getFriendInviteState(userID, shared),
      outcomes[userID],
    );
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

  // The user's groups, to pick everybody from one at once (docs/groups.md, 4.8).
  const areGroupsShown = useGroupSessionsEnabled() && !isLoading && mayInvite;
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
    setErrorKind(null);
    setSentCount(null);
    setSelected(picked);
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

  const {show, sheet} = usePlusLimitSheet('SHARED_SESSION_PEOPLE');
  const send = () => {
    if (isSending || sendable.length === 0) {
      return;
    }
    const sent = sendable;
    setIsSending(true);
    setErrorKind(null);
    setSentCount(null);
    const leaveSessionId = sessionToLeave?.sessionId;
    shareWithFriends(sessionId, sent, leaveSessionId)
      .then(result => {
        setOutcomes(current => ({...current, ...result}));
        // Friends ticked while the send was on its way stay ticked.
        setSelected(current => current.filter(id => !sent.includes(id)));
        setSentCount(summarizeInviteOutcomes(result).invited);
      })
      .catch((error: unknown) => {
        const currentSessionId = SharedSession.getCurrentSharedSessionId(error);
        if (currentSessionId && currentSessionId !== leaveSessionId) {
          // The line over the button says so now, and the next tap agrees.
          setNamedSessionId(currentSessionId);
          return;
        }
        const refusal = getPlusLimitRefusal(error);
        if (refusal && show(undefined, refusal.limit)) {
          return;
        }
        setErrorKind(getJoinErrorKind(error));
      })
      .finally(() => {
        setIsSending(false);
      });
  };

  const hasSent = sentCount !== null;
  const isDone = sendable.length === 0 && hasSent;

  const renderFooterMessage = () => {
    let message: string | null = null;
    let isError = false;
    if (errorKind) {
      message = translate(getSharedSessionInviteErrorKey(errorKind));
      isError = true;
    } else if (formerStatus) {
      message = translate('sharedSessionAdmin.notInSession');
    } else if (!mayInvite) {
      message = translate('sharedSessionInvites.picker.onlyHost');
    } else if (remainingSlots === 0) {
      message = translate('sharedSessionInvites.picker.full');
    } else if (isAtLimit) {
      message = translate('sharedSessionInvites.picker.roomLeft', {
        count: remainingSlots,
      });
    } else if (sentCount) {
      message = translate('sharedSessionInvites.picker.sent', {
        count: sentCount,
      });
    }
    if (!message) {
      return null;
    }
    return (
      <Text
        style={[
          styles.textLabelSupporting,
          styles.textAlignCenter,
          styles.mb3,
          isError && styles.textDanger,
        ]}
        testID="session-invite-friends-message">
        {message}
      </Text>
    );
  };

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
          {sessionToLeave?.notice ? (
            <Text
              style={[styles.textNormal, styles.textAlignCenter, styles.mb3]}
              testID="session-invite-friends-leave">
              {sessionToLeave.notice}
            </Text>
          ) : null}
          {renderFooterMessage()}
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
            isDisabled={
              !isDone && (sendable.length === 0 || isOffline || !mayInvite)
            }
            testID="session-invite-friends-send"
          />
        </FixedFooter>
      ) : null}
      <PlusLimitGate sheet={sheet} onGoOn={send} />
    </>
  );
}

/**
 * The friend picker of a live session (`drinking-session/:sessionId/invite-friends`),
 * reached from the session's invite sheet. Shows the not-found view while
 * shared sessions are off.
 */
function SessionInviteFriendsScreen({route}: SessionInviteFriendsScreenProps) {
  const {translate} = useLocalize();
  const isSharedSessionsEnabled = useSharedSessionsEnabled();
  if (!isSharedSessionsEnabled) {
    return <NotFoundScreen />;
  }
  return (
    <ScreenWrapper
      testID={SessionInviteFriendsScreen.displayName}
      includeSafeAreaPaddingBottom>
      <HeaderWithBackButton
        title={translate('sharedSessionInvites.picker.title')}
        onBackButtonPress={() => Navigation.goBack()}
      />
      <SessionInviteFriendsPicker sessionId={route.params.sessionId} />
    </ScreenWrapper>
  );
}

SessionInviteFriendsScreen.displayName = 'SessionInviteFriendsScreen';

export default SessionInviteFriendsScreen;
