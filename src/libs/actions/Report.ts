import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import type {ValueOf} from 'type-fest';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as ErrorUtils from '@libs/ErrorUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {PrivacyActionState} from '@src/types/onyx';

/**
 * Reporting a user is feedback-shaped, not block-shaped: it is additive,
 * server-only, admin-reviewed content (reviewed later via kiroku-cli, #766). The
 * server owns the generated id, `submit_time`, and the reporter id (derived from
 * the caller's Firebase ID token), so the client passes only the reported user,
 * a reason, and an optional free-text description. There is no client-side
 * report collection, and the reporter never sees their own submitted reports.
 * What the client does keep is the outcome of the write, per reported user, in
 * `PRIVACY_METADATA`: `API.write` never reports a refusal back to its caller,
 * and a screen must not say "Report received" before the server has said so.
 *
 * Unlike block, reporting carries no unfriend side effect, and the action is
 * profile-agnostic: it works for any user id, even though every profile the app
 * can currently navigate to belongs to a friend (so the entry point lives in the
 * friend-management popover beside Block). Part of the moderation epic (#757)
 * required for App Store Guideline 1.2.
 *
 * `objectPath` narrows a report to one of the user's session photos (RFC §9).
 * Blocking already hides a whole user, so naming a single photo is the finer
 * tool: it tells a moderator exactly which image to look at. The server
 * validates the path belongs to the reported user, so a bogus one is rejected
 * rather than filed.
 *
 * `sessionId` narrows a report to one of the user's drinking sessions in the
 * same way. The session can be gone by the time the queued report is sent (its
 * owner deleted it), and the user may have left the screen by then, so the
 * report must not be lost: when the server can't find the session, the report is filed against the person instead, with the same
 * reason and description (`Middleware/ReportSessionFallback`). That happens in
 * place at the head of the request queue, so it still reaches the server
 * before a block queued after it.
 */

type ReportReason = ValueOf<typeof CONST.REPORT.REASON>;

/** `merge privacyMetadata { reports: { [otherUserId]: state } }` */
function reportState(
  otherUserId: string,
  state: PrivacyActionState,
): OnyxUpdate {
  return {
    onyxMethod: Onyx.METHOD.MERGE,
    key: ONYXKEYS.PRIVACY_METADATA,
    value: {reports: {[otherUserId]: state}},
  };
}

function reportUser(
  otherUserId: string,
  reason: ReportReason,
  description?: string,
  objectPath?: string,
  sessionId?: string,
) {
  const optimisticData = [
    reportState(otherUserId, {
      pendingAction: CONST.RED_BRICK_ROAD_PENDING_ACTION.ADD,
      errors: null,
      isConfirmed: null,
    }),
  ];
  const successData = [
    reportState(otherUserId, {pendingAction: null, isConfirmed: true}),
  ];
  const failureData = [
    reportState(otherUserId, {
      pendingAction: null,
      errors: ErrorUtils.getMicroSecondOnyxErrorWithTranslationKey(
        'errors.user.couldNotReportUser.message',
      ),
    }),
  ];
  API.write(
    WRITE_COMMANDS.REPORT_USER,
    {otherUserId, reason, description, objectPath, sessionId},
    {optimisticData, successData, failureData},
  );
}

/** Forget how an earlier report of this user ended, before making another. */
function forgetReportOutcome(otherUserId: string) {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {
    reports: {[otherUserId]: {errors: null, isConfirmed: null}},
  });
}

function clearReportError(otherUserId: string) {
  Onyx.merge(ONYXKEYS.PRIVACY_METADATA, {
    reports: {[otherUserId]: {errors: null}},
  });
}

export {reportUser, forgetReportOutcome, clearReportError};
export type {ReportReason};
