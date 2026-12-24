import type {Errors, PendingAction} from '@src/types/onyx/OnyxCommon';
import {isEmptyObject} from '@src/types/utils/EmptyObject';
import isHiddenByPendingDelete from './isHiddenByPendingDelete';

type Row = {
  key: string;
  pendingAction?: PendingAction | null;
  errors?: Errors | null;
};

/**
 * The `order` for `useSteadyPress`, for rows wrapped in `OfflineWithFeedback`.
 * It says what is drawn: a row on its way out is hidden while the data still has
 * it, and an error is a line under its row, so it moves the rows below when it
 * comes and when it's closed.
 */
function getDrawnRowOrder(rows: Row[], isOffline: boolean): string {
  return rows
    .filter(row => !isHiddenByPendingDelete(row, isOffline))
    .map(({key, errors}) => (isEmptyObject(errors) ? key : `${key}+error`))
    .join();
}

export default getDrawnRowOrder;
