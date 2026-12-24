import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type OnyxRequest from '@src/types/onyx/Request';
import {WRITE_COMMANDS} from './API/types';
import type {RequestError} from './Network/SequentialQueue';

/**
 * What a refused write leaves behind for the user to be told
 * (`RefusedWriteAlert`), when whoever made the write said what that is. The
 * queue applies it in one step with the rollback, before it forgets the request
 * (`API/index`).
 */
function getRefusalUpdates(
  request: OnyxRequest,
  error: RequestError,
): OnyxUpdate[] {
  // A 401 signs the user out, and there is nobody left to tell.
  if (
    !request.refusalError ||
    Number(error.status) === CONST.HTTP_STATUS.UNAUTHORIZED
  ) {
    return [];
  }
  const at = Date.now();
  return [
    {
      onyxMethod: Onyx.METHOD.MERGE,
      key: ONYXKEYS.REFUSED_WRITES,
      value: {[request.requestID ?? at]: {error: request.refusalError, at}},
    },
  ];
}

/**
 * Whether the server refused only because it was done before: the photo is gone,
 * removed on another device or with its session. There is nothing to undo then,
 * and nothing to tell.
 */
function isAlreadyDone(request: OnyxRequest, error: RequestError): boolean {
  return (
    request.command === WRITE_COMMANDS.DELETE_SESSION_PHOTO &&
    Number(error.status) === CONST.HTTP_STATUS.NOT_FOUND
  );
}

export {getRefusalUpdates, isAlreadyDone};
