import React from 'react';
import SendFriendRequestButton from '@components/Search/SendFriendRequestButton';
import {useFirebase} from '@context/global/FirebaseContext';
import useCurrentUserData from '@hooks/useCurrentUserData';
import type {UserID} from '@src/types/onyx/OnyxCommon';

type AddJoinedFriendProps = {
  /** Somebody in the user's link, or asked to join it */
  userID: UserID;
};

/**
 * The button the search shows for somebody the user isn't friends with, or where
 * that stands. Renders nothing for a friend and for the user.
 */
function AddJoinedFriend({userID}: AddJoinedFriendProps) {
  const {auth} = useFirebase();
  const userData = useCurrentUserData();
  const currentUserID = auth.currentUser?.uid;

  if (
    !currentUserID ||
    userID === currentUserID ||
    userData?.friends?.[userID]
  ) {
    return null;
  }
  return (
    <SendFriendRequestButton
      userFrom={currentUserID}
      userTo={userID}
      requestStatus={userData?.friend_requests?.[userID]}
      alreadyAFriend={false}
    />
  );
}

AddJoinedFriend.displayName = 'AddJoinedFriend';

export default AddJoinedFriend;
