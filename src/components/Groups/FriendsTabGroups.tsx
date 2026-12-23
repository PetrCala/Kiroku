import {useIsFocused} from '@react-navigation/native';
import React, {useState} from 'react';
import {useOnyx} from 'react-native-onyx';
import useGroupList from '@hooks/useGroupList';
import ONYXKEYS from '@src/ONYXKEYS';
import GroupInviteRows from './GroupInviteRows';
import GroupStrip from './GroupStrip';

type FriendsTabGroupsProps = {
  /** Whether there are friends on screen under this, which it would push down */
  isListShown: boolean;
};

/**
 * What the Friends tab shows of groups above the friends: the invites waiting
 * for an answer, then the user's groups (docs/groups.md, 4.1). Nothing without
 * either, and nothing with groups off.
 *
 * On a device that never read the groups, they can come after the friends are
 * on screen. They'd push the list down under the reader's finger, so for that
 * one visit they stay away and the next one has them.
 */
function FriendsTabGroups({isListShown}: FriendsTabGroupsProps) {
  const {groups, invites, isLoaded} = useGroupList();
  const [, {status: storageStatus}] = useOnyx(ONYXKEYS.GROUP_LIST);
  const isFocused = useIsFocused();

  // Adjusted during render (React's pattern for state that follows props), so
  // no frame shows the groups before they're held back.
  const [wasFocused, setWasFocused] = useState(isFocused);
  const [isHeldBack, setIsHeldBack] = useState(false);
  if (isFocused !== wasFocused) {
    setWasFocused(isFocused);
    if (isFocused) {
      setIsHeldBack(false);
    }
  } else if (
    isFocused &&
    isListShown &&
    storageStatus === 'loaded' &&
    !isLoaded &&
    !isHeldBack
  ) {
    setIsHeldBack(true);
  }

  if (isHeldBack) {
    return null;
  }
  return (
    <>
      {invites.length > 0 && <GroupInviteRows invites={invites} />}
      {groups.length > 0 && <GroupStrip groups={groups} />}
    </>
  );
}

FriendsTabGroups.displayName = 'FriendsTabGroups';

export default FriendsTabGroups;
