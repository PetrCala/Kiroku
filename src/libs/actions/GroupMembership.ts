import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import generatePushID from '@libs/generatePushID';
import {normalizeGroupName} from '@libs/GroupUtils';
import {
  noteGroupEntered,
  withGroupCheck,
  withGroupExit,
} from '@userActions/Group';
import CONST from '@src/CONST';
import type {
  GroupIconKey,
  GroupID,
  GroupPreview,
  GroupRole,
  SessionInviteOutcome,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Getting into groups and out of them, and the people in them (docs/groups.md,
 * 4.2 to 4.7). Live calls like the ones in `Group`, and like those they reject
 * with what `getGroupErrorKind` reads. When one resolves, whatever it changed
 * is in Onyx.
 */

/** What the user picked for a new group. */
type NewGroup = {
  /** The name, as typed */
  name: string;

  /** The picture */
  icon: GroupIconKey;

  /**
   * The id it gets (`generateGroupID`). Keep it while the screen is open: trying
   * again with the same one can't make a second group.
   */
  groupID: GroupID;
};

/** An id for a group that's about to be made. */
function generateGroupID(): GroupID {
  return generatePushID();
}

/** Make a group with the user as its owner. Resolves with its id. */
async function createGroup({name, icon, groupID}: NewGroup): Promise<GroupID> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.CREATE_GROUP,
    {group_id: groupID, name: normalizeGroupName(name), icon},
  );
  noteGroupEntered();
  return response?.groupId ?? groupID;
}

/**
 * What's behind a group's link. Signed out it's the name and the picture only.
 * Signed in it also says how many people are in it, which friends, and, for
 * somebody who's in it already, its id. One 404 for every dead link.
 */
async function fetchGroupCodePreview(
  code: string,
  isSignedIn: boolean,
): Promise<GroupPreview> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    isSignedIn
      ? SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_JOIN_PREVIEW
      : SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE_PREVIEW,
    {code},
  );
  if (!response?.groupPreview) {
    throw new Error('Group preview missing from the response');
  }
  return response.groupPreview;
}

/** What the user is invited to, before they answer. A 404 without an invite. */
async function fetchGroupInvitePreview(
  groupID: GroupID,
): Promise<GroupPreview> {
  const response = await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_INVITE_PREVIEW,
      {groupID},
    ),
  );
  if (!response?.groupPreview) {
    throw new Error('Group preview missing from the response');
  }
  return response.groupPreview;
}

/**
 * Join the group behind a link. Resolves with its id. Joining one the user is in
 * already succeeds and changes nothing.
 */
async function joinGroup(code: string): Promise<GroupID> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.JOIN_GROUP,
    {code},
  );
  if (!response?.groupId) {
    throw new Error('Group id missing from the join response');
  }
  noteGroupEntered();
  return response.groupId;
}

/**
 * Answer an invite to a group. Accepting joins it, and into a full one it's a
 * `full` with the invite left as it is. Declining drops the invite, and nobody
 * is told.
 */
async function respondToGroupInvite(
  groupID: GroupID,
  isAccepting: boolean,
): Promise<void> {
  await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_GROUP_INVITE,
      {groupID, accept: isAccepting},
    ),
  );
  if (isAccepting) {
    noteGroupEntered();
  }
}

/**
 * Invite friends to the group, 39 at most in one call. Resolves with what
 * happened to each of them; `unable` is one word for every reason that isn't the
 * user's to know. A full group refuses the whole call with `full`.
 */
async function inviteToGroup(
  groupID: GroupID,
  userIDs: UserID[],
): Promise<Record<UserID, SessionInviteOutcome>> {
  const response = await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_GROUP,
      {groupID, user_ids: [...new Set(userIDs)]},
    ),
  );
  return response?.groupInvites ?? {};
}

/** Take back an invite nobody has answered. */
async function withdrawGroupInvite(
  groupID: GroupID,
  userID: UserID,
): Promise<void> {
  await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.WITHDRAW_GROUP_INVITE,
      {groupID, user_id: userID},
    ),
  );
}

/**
 * Leave the group. Nobody is told, except whoever takes over from an owner. An
 * owner names who that is; without a name the server picks. The last one out
 * ends the group.
 */
async function leaveGroup(
  groupID: GroupID,
  successorID?: UserID,
): Promise<void> {
  await withGroupExit(
    groupID,
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(SIDE_EFFECT_REQUEST_COMMANDS.LEAVE_GROUP, {
      groupID,
      ...(successorID ? {successor_id: successorID} : {}),
    }),
  );
}

/** Take somebody out of the group. They aren't told, and the link won't let them back in. */
async function removeGroupMember(
  groupID: GroupID,
  userID: UserID,
): Promise<void> {
  await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.REMOVE_GROUP_MEMBER,
      {groupID, user_id: userID},
    ),
  );
}

async function setGroupRole(
  groupID: GroupID,
  userID: UserID,
  role: GroupRole,
): Promise<void> {
  await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_ROLE,
      {groupID, user_id: userID, role},
    ),
  );
}

/** Make somebody an admin, or a plain member again. Owner only. */
function setGroupAdmin(
  groupID: GroupID,
  userID: UserID,
  isAdmin: boolean,
): Promise<void> {
  return setGroupRole(
    groupID,
    userID,
    isAdmin ? CONST.GROUP.ROLE.ADMIN : CONST.GROUP.ROLE.MEMBER,
  );
}

/** Hand the group over and stay in it as an admin. Owner only. */
function handOverGroup(groupID: GroupID, userID: UserID): Promise<void> {
  return setGroupRole(groupID, userID, CONST.GROUP.ROLE.OWNER);
}

export {
  createGroup,
  fetchGroupCodePreview,
  fetchGroupInvitePreview,
  generateGroupID,
  handOverGroup,
  inviteToGroup,
  joinGroup,
  leaveGroup,
  removeGroupMember,
  respondToGroupInvite,
  setGroupAdmin,
  withdrawGroupInvite,
};
export type {NewGroup};
