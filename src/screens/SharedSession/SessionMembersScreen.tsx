import React from 'react';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';

/**
 * Stub for the route's contract (Sessions v2 W6a, `w6a-app-contract.md`).
 * P2b fills this file in. Until then it shows the not-found view, which is
 * also what a route behind `SHARED_SESSIONS` shows while the flag is off.
 */
function SessionMembersScreen() {
  return <NotFoundScreen />;
}

SessionMembersScreen.displayName = 'SessionMembersScreen';

export default SessionMembersScreen;
