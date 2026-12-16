import type {ValueOf} from 'type-fest';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import type CONST from '@src/CONST';

/**
 * Reporting a user is feedback-shaped, not block-shaped: it is additive,
 * server-only, admin-reviewed content (reviewed later via kiroku-cli, #766). The
 * server owns the generated id, `submit_time`, and the reporter id (derived from
 * the caller's Firebase ID token), so the client passes only the reported user,
 * a reason, and an optional free-text description. Like `submitFeedback` /
 * `reportABug` in `Feedback.ts`, this is a fire-and-forget write with no
 * `onyxData` — there is no client-side report collection to optimistically
 * mutate, and the reporter never sees their own submitted reports. The caller
 * surfaces a success confirmation; a dismissible error is raised at the call
 * site (mirroring the block flow) if the write throws synchronously.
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
 * owner deleted it), and the screen has already said "Report received" by
 * then, so the report must not be lost: when the server can't find the
 * session, the report is filed against the person instead, with the same
 * reason and description (`Middleware/ReportSessionFallback`). That happens in
 * place at the head of the request queue, so it still reaches the server
 * before a block queued after it.
 */

type ReportReason = ValueOf<typeof CONST.REPORT.REASON>;

function reportUser(
  otherUserId: string,
  reason: ReportReason,
  description?: string,
  objectPath?: string,
  sessionId?: string,
) {
  API.write(WRITE_COMMANDS.REPORT_USER, {
    otherUserId,
    reason,
    description,
    objectPath,
    sessionId,
  });
}

export {reportUser};
export type {ReportReason};
