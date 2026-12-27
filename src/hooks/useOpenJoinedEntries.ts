import {useEffect, useRef} from 'react';
import {askForNewcomer, onBehind} from '@libs/JoinedEntriesReads';
import {getJoinedPeople} from '@libs/JoinedSessionUtils';
import {openJoinedEntries} from '@userActions/JoinedSession';
import {useFirebase} from '@context/global/FirebaseContext';
import type {JoinedSessionId} from '@src/types/onyx';
import useCurrentUserData from './useCurrentUserData';
import useIsOnScreen from './useIsOnScreen';
import useJoinedSession from './useJoinedSession';
import useJoinedSessionsEnabled from './useJoinedSessionsEnabled';
import useNetwork from './useNetwork';

/**
 * Read the others' sessions in a link for what shows their running numbers
 * (`useJoinedRows`), the live screen's "Everyone" tab: when it comes into view,
 * also after the phone was locked, once the device is back online, and when
 * somebody joins, whose preferences this device may not have, or becomes a
 * friend, whose session it may not read before. In between every change is
 * pushed, and nothing is asked for, unless a push finds that the last read had
 * failed.
 *
 * @param joinedID - `undefined` for a session that isn't in any, and while the
 *   numbers are out of sight
 */
function useOpenJoinedEntries(joinedID: JoinedSessionId | undefined): void {
  const isOnScreen = useIsOnScreen();
  const isEnabled = useJoinedSessionsEnabled();
  const {isOffline} = useNetwork();
  const {auth} = useFirebase();
  const joined = useJoinedSession(joinedID);
  const ownUserID = auth?.currentUser?.uid;
  const {friends} = useCurrentUserData();
  // Somebody who left and came back is there with another session, and somebody
  // the user has made friends with here may have one to show.
  const people = getJoinedPeople(joined)
    .filter(({userID}) => userID !== ownUserID)
    .map(({userID, member}) =>
      [userID, member.session_id, friends?.[userID] ? 'friend' : ''].join('/'),
    )
    .join(',');
  const canRead = isOnScreen && isEnabled && !isOffline;
  // Who was in which link the last time. Not known until the link is here.
  const lastSeen = useRef<{joinedID: JoinedSessionId; people: string[]}>(
    undefined,
  );

  useEffect(() => {
    if (!canRead || !joinedID) {
      return;
    }
    // This read has whoever came while nobody was looking.
    lastSeen.current = undefined;
    openJoinedEntries(joinedID);
    return onBehind(joinedID, () => {
      openJoinedEntries(joinedID);
    });
  }, [canRead, joinedID]);

  const isLinkHere = !!joined;
  useEffect(() => {
    if (!joinedID || !isLinkHere) {
      return;
    }
    const before = lastSeen.current;
    const now = people.split(',').filter(Boolean);
    lastSeen.current = {joinedID, people: now};
    const hasSomebodyJoined =
      before?.joinedID === joinedID &&
      now.some(person => !before.people.includes(person));
    if (canRead && hasSomebodyJoined) {
      askForNewcomer(joinedID);
    }
  }, [canRead, joinedID, isLinkHere, people]);
}

export default useOpenJoinedEntries;
