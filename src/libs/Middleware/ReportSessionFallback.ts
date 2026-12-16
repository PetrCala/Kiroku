import {WRITE_COMMANDS} from '@libs/API/types';
import Log from '@libs/Log';
import * as Request from '@libs/Request';
import CONST from '@src/CONST';
import type OnyxRequest from '@src/types/onyx/Request';
import type Middleware from './types';

/**
 * Keeps a session report from being lost when its session is gone.
 *
 * A report is fire-and-forget: the screen says "Report received" as soon as it
 * is queued. If the reported session can no longer be found by the time the
 * report is sent (its owner deleted it, say), the server answers 404 and
 * stores nothing, and the queue would drop the report without anyone knowing.
 * Instead, this replays the same report without `sessionId`, so it is filed
 * against the person with the same reason and description.
 *
 * The replay happens inside the queued request's own processing, the way
 * `Reauthentication` replays after a token refresh, so the queue does not move
 * on until it settles: a block queued after the report still reaches the
 * server after it. The replay keeps the request's idempotency key, which the
 * failed attempt left unused, so a retry after an app restart cannot file the
 * report twice.
 */
const ReportSessionFallback: Middleware = (
  response,
  request,
  isFromSequentialQueue,
) =>
  response.catch((error: unknown) => {
    if (!shouldFallBack(request, error)) {
      throw error;
    }
    const {sessionId, ...personReportData} = request.data ?? {};
    Log.info(
      '[ReportSessionFallback] Session not found; filing the report against the person',
      false,
      {sessionId},
    );
    const personReport: OnyxRequest = {...request, data: personReportData};
    return Request.processWithMiddleware(personReport, isFromSequentialQueue);
  });

function shouldFallBack(request: OnyxRequest, error: unknown): boolean {
  if (request.command !== WRITE_COMMANDS.REPORT_USER) {
    return false;
  }
  if (typeof request.data?.sessionId !== 'string') {
    return false;
  }
  const status =
    error instanceof Error && 'status' in error ? Number(error.status) : NaN;
  return status === CONST.HTTP_STATUS.NOT_FOUND;
}

export default ReportSessionFallback;
