import React from 'react';
import {View} from 'react-native';
import * as KirokuIcons from '@components/Icon/KirokuIcons';
import MenuItem from '@components/MenuItem';
import useLocalize from '@hooks/useLocalize';
import useSharedSessionsEnabled from '@hooks/useSharedSessionsEnabled';
import Navigation from '@libs/Navigation/Navigation';
import ROUTES from '@src/ROUTES';

/**
 * "Join a session" on the Friends tab: the way to type a shared session's code
 * by hand (contract default 4). It lives here rather than on Home, so the
 * start button there keeps its one job. Renders nothing while
 * `SHARED_SESSIONS` is off.
 */
function JoinSessionEntry() {
  const {translate} = useLocalize();
  const isEnabled = useSharedSessionsEnabled();
  if (!isEnabled) {
    return null;
  }
  return (
    <View testID="friends-join-session">
      <MenuItem
        title={translate('sharedSessionJoin.friendsTabEntry')}
        icon={KirokuIcons.Users}
        shouldShowRightIcon
        onPress={() => Navigation.navigate(ROUTES.SHARED_SESSION_JOIN_CODE)}
      />
    </View>
  );
}

JoinSessionEntry.displayName = 'JoinSessionEntry';

export default JoinSessionEntry;
