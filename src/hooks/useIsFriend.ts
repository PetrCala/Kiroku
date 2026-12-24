import {useCallback} from 'react';
import type {OnyxEntry} from 'react-native-onyx';
import {useOnyx} from 'react-native-onyx';
import {useFirebase} from '@context/global/FirebaseContext';
import ONYXKEYS from '@src/ONYXKEYS';
import type {UserDataList} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Whether this person is a friend of the signed-in user. The server lets a
 * friend read more, so what reads a person's data reads it again when this
 * changes.
 */
function useIsFriend(userID: UserID): boolean {
  const {auth} = useFirebase();
  const currentUserID = auth?.currentUser?.uid;
  const selector = useCallback(
    (users: OnyxEntry<UserDataList>) =>
      !!currentUserID && !!users?.[currentUserID]?.friends?.[userID],
    [currentUserID, userID],
  );
  const [isFriend = false] = useOnyx(ONYXKEYS.USER_DATA_LIST, {selector});
  return isFriend;
}

export default useIsFriend;
