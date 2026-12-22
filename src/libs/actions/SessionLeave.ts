import type {DrinkingSessionId} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import * as DrinkRemoval from './DrinkRemoval';
import * as SharedSessionOps from './SharedSessionOps';

/**
 * Leave a shared session: the one way out of it for every screen.
 *
 * Whatever this device still holds back for the session has to go out here,
 * before anything else. Once the user has left, or handed the session on, the
 * server refuses it.
 *
 * The host names who takes over. That goes out as an op of its own ahead of the
 * leave, so when the server refuses it (the person has left meanwhile), the
 * leave still goes through and the server picks the longest-standing member.
 *
 * @param newHostID Who takes over, when the user is the host and isn't alone
 */
function leaveSession(sessionId: DrinkingSessionId, newHostID?: UserID): void {
  DrinkRemoval.sendHeldDrinkRemoval();
  if (newHostID) {
    SharedSessionOps.transferSessionAdmin(sessionId, newHostID);
  }
  SharedSessionOps.leaveSharedSession(sessionId);
}

// eslint-disable-next-line import/prefer-default-export
export {leaveSession};
