import CONST from '@src/CONST';
import type {Errors, PendingAction} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';

type PendingState = {
  pendingAction?: PendingAction | null;
  errors?: Errors | null;
};

/**
 * Whether `OfflineWithFeedback` hides what it wraps: a delete that is on its way
 * to the server. The item is still in the data then, so a list that needs to
 * know which rows the user sees has to ask. Offline the row stays, struck
 * through, and after a refusal it's back with the error.
 */
function isHiddenByPendingDelete(
  state: PendingState | undefined,
  isOffline: boolean,
): boolean {
  return (
    !isOffline &&
    state?.pendingAction === CONST.RED_BRICK_ROAD_PENDING_ACTION.DELETE &&
    isEmptyObject(state.errors)
  );
}

export default isHiddenByPendingDelete;
