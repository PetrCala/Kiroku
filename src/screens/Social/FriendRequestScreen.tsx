import {View} from 'react-native';
import type {
  FriendRequestList,
  FriendRequestStatus,
  ProfileList,
} from '@src/types/onyx';
import {useCallback, useEffect, useRef, useState} from 'react';
import * as ErrorUtils from '@libs/ErrorUtils';
import {useFirebase} from '@context/global/FirebaseContext';
import * as Friends from '@userActions/Friends';
import NoFriendUserOverview from '@components/Social/NoFriendUserOverview';
import FriendOfflineFeedback from '@components/Social/FriendOfflineFeedback';
import * as Profile from '@userActions/Profile';
import GrayHeader from '@components/Header/GrayHeader';
import {objKeys} from '@libs/DataHandling';
import isHiddenByPendingDelete from '@libs/isHiddenByPendingDelete';
import CONST from '@src/CONST';
import useCurrentUserData from '@hooks/useCurrentUserData';
import useNetwork from '@hooks/useNetwork';
import useSteadyPress from '@hooks/useSteadyPress';
import NoFriendInfo from '@components/Social/NoFriendInfo';
import {isEmptyArray, isEmptyObject} from '@src/types/utils/EmptyObject';
import FlexibleLoadingIndicator from '@components/FlexibleLoadingIndicator';
import HeaderWithBackButton from '@components/HeaderWithBackButton';
import ScreenWrapper from '@components/ScreenWrapper';
import ScrollView from '@components/ScrollView';
import Navigation from '@libs/Navigation/Navigation';
import Button from '@components/Button';
import useLocalize from '@hooks/useLocalize';
import useThemeStyles from '@hooks/useThemeStyles';
import {useOnyx} from 'react-native-onyx';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import ERRORS from '@src/ERRORS';

type FriendRequestButtonsProps = {
  requestId: UserID;

  /** Answered already, and the server hasn't said yet. */
  isAnswering: boolean;

  /** Gives the answer, unless the rows have only just moved */
  onAnswer: (giveAnswer: () => void) => void;
};

type FriendRequestComponentProps = FriendRequestButtonsProps & {
  requestStatus: FriendRequestStatus | undefined;
};

type FriendRequestItemProps = FriendRequestButtonsProps & {
  friendRequests: FriendRequestList | undefined;
  displayData: ProfileList;
};

// Component to be shown for a received friend request
function FriendRequestButtons({
  requestId,
  isAnswering,
  onAnswer,
}: FriendRequestButtonsProps) {
  const {auth} = useFirebase();
  const user = auth.currentUser;
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  if (!user) {
    return;
  }

  const handleAcceptPress = () => {
    (async () => {
      try {
        Friends.acceptFriendRequest(requestId);
      } catch (error) {
        ErrorUtils.raiseAppError(
          ERRORS.USER.FRIEND_REQUEST_ACCEPT_FAILED,
          error,
        );
      }
    })();
  };

  const handleRejectPress = () => {
    (async () => {
      try {
        Friends.deleteFriendRequest(requestId);
      } catch (error) {
        ErrorUtils.raiseAppError(ERRORS.USER.FEEDBACK_REMOVAL_FAILED, error);
      }
    })();
  };

  return (
    <View style={[styles.flexRow, styles.alignItemsCenter]}>
      <Button
        success
        key={`${requestId}-accept-request-button`}
        text={translate('friendRequestScreen.accept')}
        onPress={() => onAnswer(handleAcceptPress)}
        isDisabled={isAnswering}
      />
      <Button
        danger
        key={`${requestId}-reject-request-button`}
        text={translate('friendRequestScreen.remove')}
        onPress={() => onAnswer(handleRejectPress)}
        style={styles.ml1}
        isDisabled={isAnswering}
      />
    </View>
  );
}

// Component to be shown when the friend request is pending
function FriendRequestPending({
  requestId,
  isAnswering,
  onAnswer,
}: FriendRequestButtonsProps) {
  const {auth} = useFirebase();
  const {translate} = useLocalize();
  const styles = useThemeStyles();
  const user = auth.currentUser;

  if (!user) {
    return;
  }

  const handleRejectPress = () => {
    (async () => {
      try {
        Friends.deleteFriendRequest(requestId);
      } catch (error) {
        ErrorUtils.raiseAppError(ERRORS.USER.FEEDBACK_REMOVAL_FAILED, error);
      }
    })();
  };

  return (
    <View style={[styles.flexRow, styles.alignItemsCenter]}>
      <Button
        danger
        onPress={() => onAnswer(handleRejectPress)}
        text={translate('common.cancel')}
        isDisabled={isAnswering}
      />
    </View>
  );
}

// Component to be rendered on the right hand side of each friend request container
function FriendRequestComponent({
  requestStatus,
  requestId,
  isAnswering,
  onAnswer,
}: FriendRequestComponentProps) {
  switch (requestStatus) {
    case CONST.FRIEND_REQUEST_STATUS.RECEIVED:
      return (
        <FriendRequestButtons
          key={`${requestId}-friend-request-buttons`}
          requestId={requestId}
          isAnswering={isAnswering}
          onAnswer={onAnswer}
        />
      );
    case CONST.FRIEND_REQUEST_STATUS.SENT:
      return (
        <FriendRequestPending
          key={`${requestId}-friend-request-pending`}
          requestId={requestId}
          isAnswering={isAnswering}
          onAnswer={onAnswer}
        />
      );
    default:
      return null;
  }
}

function FriendRequestItem({
  requestId,
  friendRequests,
  displayData,
  isAnswering,
  onAnswer,
}: FriendRequestItemProps) {
  if (!friendRequests || !displayData) {
    return null;
  }
  const profileData = displayData[requestId];
  const requestStatus = friendRequests[requestId];

  return (
    <FriendOfflineFeedback
      key={`${requestId}-friend-request`}
      userID={requestId}>
      <NoFriendUserOverview
        userID={requestId}
        profileData={profileData}
        RightSideComponent={FriendRequestComponent({
          requestId,
          requestStatus,
          isAnswering,
          onAnswer,
        })}
      />
    </FriendOfflineFeedback>
  );
}

/**
 * Friend requests, received and sent, as a screen of its own. It opens from
 * the requests row of the friend list, from the Add friends hub and from a
 * friend-request notification.
 */
function FriendRequestScreen() {
  const userData = useCurrentUserData();
  const styles = useThemeStyles();
  const {translate} = useLocalize();
  const [loadingText] = useOnyx(ONYXKEYS.APP_LOADING_TEXT);
  const [userDataList] = useOnyx(ONYXKEYS.USER_DATA_LIST);
  const [hasResolvedInitial, setHasResolvedInitial] = useState<boolean>(false);
  // Request ids whose profile fetch is in flight, so a re-run (e.g. when an
  // unrelated USER_DATA_LIST merge lands) doesn't re-request the same ids.
  const inFlightRef = useRef<Set<string>>(new Set());
  const [friendsMetadata] = useOnyx(ONYXKEYS.FRIENDS_METADATA);
  const {friend_requests: friendRequests} = userData;

  // Render request profiles straight from the shared USER_DATA_LIST cache, so a
  // revisit (or a profile already pulled by the friend list) paints instantly.
  const requestIDs = objKeys(friendRequests);
  const displayData: ProfileList = {};
  for (const requestId of requestIDs) {
    const profile = userDataList?.[requestId]?.profile;
    if (profile) {
      displayData[requestId] = profile;
    }
  }

  // Fetch only the request profiles we don't already have cached and aren't
  // already fetching — replacing the old "re-fetch every request on any change"
  // path. One batched call, deduped against Onyx + the in-flight set.
  const fetchMissingProfiles = useCallback(() => {
    const missingIDs = objKeys(friendRequests).filter(
      id => !userDataList?.[id]?.profile && !inFlightRef.current.has(id),
    );
    if (isEmptyArray(missingIDs)) {
      // Nothing to fetch. Leave the cold gate alone: an empty request set, or
      // one whose profiles are all cached, already resolves `isLoading` to false
      // below without it (and resolving it during the transient empty render
      // would suppress the spinner for the real requests).
      return;
    }
    missingIDs.forEach(id => inFlightRef.current.add(id));
    Profile.fetchUserProfiles(missingIDs).finally(() => {
      missingIDs.forEach(id => inFlightRef.current.delete(id));
      setHasResolvedInitial(true);
    });
  }, [friendRequests, userDataList]);

  useEffect(() => {
    fetchMissingProfiles();
  }, [fetchMissingProfiles]);

  // Re-issue the missing-profile read when connectivity resumes.
  // `fetchUserProfiles` goes through `makeRequestWithSideEffects`, which DISCARDS
  // a read while offline instead of queueing it (unlike `API.write`), and the
  // effect above is keyed on data identity (`friendRequests`/`userDataList`) so
  // it never re-runs on reconnect — without this an offline mount leaves the
  // request profiles missing after going back online. The shared dedupe (Onyx +
  // in-flight set) means the reconnect call only fetches what's still missing.
  const {isOffline} = useNetwork({
    onReconnect: () => fetchMissingProfiles(),
  });

  // Cold-load gate only: show the spinner just for the first load of a request
  // set with nothing cached yet — never blank the list out on a later refresh.
  const isLoading =
    requestIDs.length > 0 && isEmptyObject(displayData) && !hasResolvedInitial;

  // Read straight from the data, never copied into state: a copy is a render
  // behind, and a removed row would come back for that long.
  const requestsReceived = requestIDs.filter(
    id => friendRequests?.[id] === CONST.FRIEND_REQUEST_STATUS.RECEIVED,
  );
  const requestsSent = requestIDs.filter(
    id => friendRequests?.[id] === CONST.FRIEND_REQUEST_STATUS.SENT,
  );

  // Both sections, because a row that leaves the first moves the second too. A
  // request without a profile isn't drawn.
  const answerIfSteady = useSteadyPress(
    [...requestsReceived, ...requestsSent]
      .filter(
        id =>
          !!displayData[id] &&
          !isHiddenByPendingDelete(friendsMetadata?.[id], isOffline),
      )
      .join(),
  );

  const renderRequest = (requestId: UserID) => {
    const {pendingAction, errors} = friendsMetadata?.[requestId] ?? {};
    return (
      <FriendRequestItem
        key={`${requestId}-friend-request-item`}
        requestId={requestId}
        friendRequests={friendRequests}
        displayData={displayData}
        // A request that is still being sent can be cancelled.
        isAnswering={
          !!pendingAction &&
          pendingAction !== CONST.RED_BRICK_ROAD_PENDING_ACTION.ADD &&
          isEmptyObject(errors)
        }
        onAnswer={answerIfSteady}
      />
    );
  };

  return (
    <ScreenWrapper testID={FriendRequestScreen.displayName}>
      <HeaderWithBackButton
        title={translate('socialScreen.friendRequests')}
        onBackButtonPress={Navigation.goBack}
        shouldAlignTitleStart
      />
      <ScrollView
        style={[styles.mw100]}
        contentContainerStyle={[styles.flexGrow1]}>
        {isLoading || !!loadingText ? (
          <FlexibleLoadingIndicator style={styles.mt5} />
        ) : (
          // `flexGrow` (not `flex`) so the empty state can fill the viewport
          // and center itself, while a populated list still sizes to content.
          <View style={styles.flexGrow1}>
            {!isEmptyObject(friendRequests) ? (
              <View>
                <GrayHeader
                  headerText={translate(
                    'friendRequestScreen.requestsReceived',
                    {requestsCount: requestsReceived.length},
                  )}
                />
                <View>{requestsReceived.map(renderRequest)}</View>
                <GrayHeader
                  headerText={translate('friendRequestScreen.requestsSent', {
                    requestsCount: requestsSent.length,
                  })}
                />
                <View>{requestsSent.map(renderRequest)}</View>
              </View>
            ) : (
              <NoFriendInfo
                title={translate('friendRequestScreen.lookingForNewFriends')}
              />
            )}
          </View>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
}

FriendRequestScreen.displayName = 'FriendRequestScreen';
export default FriendRequestScreen;
