import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import type {
  OpenGroupFeedParams,
  ReportGroupParams,
  UpdateGroupParams,
} from '@libs/API/parameters';
import {READ_COMMANDS, SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import {isGroupsEnabled, normalizeGroupName} from '@libs/GroupUtils';
import Log from '@libs/Log';
import {getSharedSessionErrorKind} from '@userActions/SharedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  FeedPage,
  Group,
  GroupID,
  GroupList,
  GroupMonths,
  Response,
  SessionFeedData,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';

/**
 * Groups, shown to people as "Crews" (docs/groups.md), backed by kiroku-api
 * `/v1/groups/*`: reading them, and changing the group itself. Getting in and
 * out, and the people, are in `GroupMembership`; sessions are in `GroupSession`.
 * Everything ships behind `GROUPS`, and with it off nothing here is called.
 *
 * Like `SharedSession`, these are live server calls whose outcome the screen
 * waits on, never the persisted write queue: a group left or an invite sent
 * minutes later, out of the queue, would be confusing. There's nothing
 * optimistic about them either. What changed comes back in the answer's
 * `onyxData` and is in Onyx once the call resolves. The screens turn their
 * buttons off without a connection.
 *
 * All of them reject with what `getGroupErrorKind` reads, except the reads that
 * say otherwise.
 */

/** How a group call failed, as far as the UI cares. */
type GroupErrorKind =
  /**
   * 404, one answer for everything the user may not know: not in the group, a
   * group that's gone, a dead link, a person who isn't there any more.
   */
  | 'not_found'
  /** 403: their role doesn't allow it, or doesn't any more. */
  | 'not_allowed'
  /** 409 `full`: no room for one more. */
  | 'full'
  /** 409 `too_many_groups`: the user is in as many as they can be. */
  | 'too_many_groups'
  /** 409 `not_sharing`: they don't compare their month in this group. */
  | 'not_sharing'
  /** 409 `session_not_live`: the session ended. */
  | 'session_not_live'
  /**
   * 409 `leave_current_required`: the user is in another live shared session.
   * Nothing was written. `getCurrentSharedSessionId` (`SharedSession`) says
   * which one.
   */
  | 'leave_current_required'
  /** Any other 409: an id that's taken, or sharing refused for its own reasons. */
  | 'conflict'
  /** 400 for bad language in the name. */
  | 'profanity'
  /** Any other 400: a name or a picture the server doesn't take. */
  | 'invalid'
  /** 429: too many tries. */
  | 'rate_limited'
  /** No answer at all: no connection, or the request never got through. */
  | 'offline'
  /** Anything else (a server error, an answer without what was expected). */
  | 'unknown';

/** What a group's settings can change. */
type GroupChanges = Omit<UpdateGroupParams, 'groupID'>;

/** What a report of a group says. */
type GroupReport = Omit<ReportGroupParams, 'groupID'>;

const CONFLICT_REASONS: ReadonlySet<unknown> = new Set(
  Object.values(CONST.GROUP.CONFLICT_REASON),
);

function isConflictReason(
  reason: unknown,
): reason is 'full' | 'too_many_groups' | 'not_sharing' | 'session_not_live' {
  return CONFLICT_REASONS.has(reason);
}

/**
 * What the server says about a name with bad language in it, the same as for a
 * display name. Only for an answer without a `reason`.
 */
const PROFANITY_MESSAGE = /inappropriate language/i;

/**
 * Map a failed group request to what the screen shows. The status says most of
 * it, and the body's `reason` tells the 409s apart. No status at all means that
 * the request never reached the server.
 */
function getGroupErrorKind(error: unknown): GroupErrorKind {
  const kind = getSharedSessionErrorKind(error);
  if (
    kind === 'offline' ||
    kind === 'not_found' ||
    kind === 'leave_current_required' ||
    kind === 'rate_limited'
  ) {
    return kind;
  }
  if (kind === 'unable' || kind === 'permission') {
    return 'not_allowed';
  }
  if (!(error instanceof HttpsError)) {
    return 'unknown';
  }
  if (kind === 'conflict') {
    const reason = error.data?.reason;
    return isConflictReason(reason) ? reason : 'conflict';
  }
  if (Number(error.status) === CONST.HTTP_STATUS.BAD_REQUEST) {
    const {reason, message} = error.data ?? {};
    if (reason === CONST.GROUP.NAME_REASON.LANGUAGE) {
      return 'profanity';
    }
    if (reason === CONST.GROUP.NAME_REASON.INVALID) {
      return 'invalid';
    }
    return typeof message === 'string' && PROFANITY_MESSAGE.test(message)
      ? 'profanity'
      : 'invalid';
  }
  return 'unknown';
}

// What this device holds about groups, to find what has to go once the list no
// longer has a group.
let storedList: GroupList | undefined;
Onyx.connectWithoutView({
  key: ONYXKEYS.GROUP_LIST,
  callback: value => {
    storedList = value ?? undefined;
  },
});
let storedGroups: Record<string, Group | undefined> = {};
Onyx.connectWithoutView({
  key: ONYXKEYS.COLLECTION.GROUP,
  waitForCollectionCallback: true,
  callback: value => {
    storedGroups = value ?? {};
  },
});
let storedFeeds: Record<string, SessionFeedData | undefined> = {};
Onyx.connectWithoutView({
  key: ONYXKEYS.COLLECTION.GROUP_FEED,
  waitForCollectionCallback: true,
  callback: value => {
    storedFeeds = value ?? {};
  },
});
let storedMonths: Record<string, GroupMonths | undefined> = {};
Onyx.connectWithoutView({
  key: ONYXKEYS.COLLECTION.GROUP_MONTHS,
  waitForCollectionCallback: true,
  callback: value => {
    storedMonths = value ?? {};
  },
});

/** When the list was last read, and whose it was. */
let lastListRead: {userID: UserID | undefined; at: number} | undefined;

/** The list read that's on its way. */
let listRead:
  {userID: UserID | undefined; promise: Promise<boolean>} | undefined;

/**
 * Counts the groups this device has entered. An answer to a list read that was
 * asked before one of them doesn't have it.
 */
let enteredCount = 0;

/** When each group's month was last read. Forgotten with the user. */
let monthsReadAt: {userID: UserID | undefined; byGroup: Map<GroupID, number>} =
  {userID: undefined, byGroup: new Map()};

function getCurrentUserID(): UserID | undefined {
  return getFirebaseAuth().currentUser?.uid;
}

/** The groups a list read answered with. `undefined` when it brought no list. */
function getAnsweredGroupIDs(
  response: Response | void,
): ReadonlySet<GroupID> | undefined {
  const update = response?.onyxData?.find(
    ({key, onyxMethod}) =>
      key === ONYXKEYS.GROUP_LIST && onyxMethod === Onyx.METHOD.SET,
  );
  if (!update) {
    return undefined;
  }
  const list = update.value as GroupList | null | undefined;
  return new Set(Object.keys(list?.groups ?? {}));
}

/**
 * Remove what the device holds of groups the user isn't in any more. Most of the
 * time the server has done it already; this is for a device that missed it.
 */
function removeOtherGroups(groupIDs: ReadonlySet<GroupID>): void {
  const removals: Record<string, null> = {};
  const held: Array<[prefix: string, keys: string[]]> = [
    [ONYXKEYS.COLLECTION.GROUP, Object.keys(storedGroups)],
    [ONYXKEYS.COLLECTION.GROUP_FEED, Object.keys(storedFeeds)],
    [ONYXKEYS.COLLECTION.GROUP_MONTHS, Object.keys(storedMonths)],
  ];
  held.forEach(([prefix, keys]) =>
    keys
      .filter(key => !groupIDs.has(key.slice(prefix.length)))
      .forEach(key => {
        removals[key] = null;
      }),
  );
  if (Object.keys(removals).length > 0) {
    Onyx.multiSet(removals);
  }
}

/**
 * Read the list and take out what it no longer has. Resolves with whether an
 * answer came.
 */
async function readGroupList(userID: UserID | undefined): Promise<boolean> {
  const enteredBefore = enteredCount;
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  const response = await API.makeRequestWithSideEffects(
    READ_COMMANDS.OPEN_GROUP_LIST,
    {},
    {},
    CONST.API_REQUEST_TYPE.READ,
  );
  const groupIDs = getAnsweredGroupIDs(response);
  if (!groupIDs || getCurrentUserID() !== userID) {
    return false;
  }
  if (enteredCount !== enteredBefore) {
    // The user got into a group meanwhile, and this answer may be from before.
    return readGroupList(userID);
  }
  lastListRead = {userID, at: Date.now()};
  removeOtherGroups(groupIDs);
  return true;
}

/**
 * Read the user's groups and invites (`groupList`), and remove from the device
 * every group that isn't in the answer. Called at app open, on a reconnect and
 * when the Friends tab gets focus, and at most once a minute whoever asks, unless
 * `isForced`. Resolves with whether the list is fresh now; a read that failed
 * changes nothing and is tried again the next time. Does nothing with groups off.
 */
function refreshGroupList({
  isForced = false,
}: {isForced?: boolean} = {}): Promise<boolean> {
  const userID = getCurrentUserID();
  if (!isGroupsEnabled() || !userID) {
    return Promise.resolve(false);
  }
  if (listRead?.userID === userID) {
    return listRead.promise;
  }
  const isFresh =
    lastListRead?.userID === userID &&
    Date.now() - lastListRead.at < CONST.GROUP.LIST_REFRESH_INTERVAL;
  if (isFresh && !isForced) {
    return Promise.resolve(true);
  }
  const promise = readGroupList(userID).finally(() => {
    listRead = undefined;
  });
  listRead = {userID, promise};
  return promise;
}

/**
 * Run a request about one group. A 404 can mean that the user isn't in it any
 * more, so the list is read again before the error goes on: the list decides
 * whether the group is still shown, not the 404 itself.
 */
async function withGroupCheck<T>(request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (error) {
    if (getGroupErrorKind(error) === 'not_found') {
      await refreshGroupList({isForced: true});
    }
    throw error;
  }
}

/** Remember that the user has just got into a group. */
function noteGroupEntered(): void {
  enteredCount += 1;
}

/**
 * Read one group into `groups_<id>`: its people, the invites and the sessions
 * that are on. When it resolves, the list has the group too. That matters for
 * one the user got into on another device and opens from a notification.
 */
async function openGroup(groupID: GroupID): Promise<void> {
  if (!isGroupsEnabled()) {
    Log.info('[Group] Not reading, groups are off', false, {groupID});
    return;
  }
  await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(READ_COMMANDS.OPEN_GROUP, {groupID}),
  );
  if (!storedList?.groups?.[groupID]) {
    await refreshGroupList({isForced: true});
  }
}

/**
 * Whether a group's month was read in the last ten minutes. The server keeps the
 * counts that long, so asking sooner brings nothing new.
 */
function isGroupMonthsFresh(groupID: GroupID): boolean {
  const readAt =
    monthsReadAt.userID === getCurrentUserID()
      ? monthsReadAt.byGroup.get(groupID)
      : undefined;
  return (
    readAt !== undefined &&
    Date.now() - readAt < CONST.GROUP.MONTHS_REFRESH_INTERVAL
  );
}

/**
 * Read a group's comparison into `groupMonths_<id>`. Only for somebody who takes
 * part in it; for anybody else it's a `not_sharing`.
 */
async function openGroupMonths(groupID: GroupID): Promise<void> {
  if (!isGroupsEnabled()) {
    return;
  }
  await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(READ_COMMANDS.OPEN_GROUP_MONTHS, {groupID}),
  );
  const userID = getCurrentUserID();
  if (monthsReadAt.userID !== userID) {
    monthsReadAt = {userID, byGroup: new Map()};
  }
  monthsReadAt.byGroup.set(groupID, Date.now());
}

/**
 * One page of the sessions of the members who are friends, into
 * `groupFeed_<id>`. Like Home's (`SessionFeed.fetchFeedPage`): without `before`
 * it's the newest page, which replaces what's there. `undefined` when the page
 * didn't come, which says nothing about where the feed ends.
 */
async function fetchGroupFeedPage(
  groupID: GroupID,
  before: string | undefined,
  limit: number = CONST.SESSION_FEED_PAGE_SIZE,
): Promise<FeedPage | undefined> {
  const parameters: OpenGroupFeedParams = {groupID, limit, before};
  try {
    const response = await withGroupCheck(
      // eslint-disable-next-line rulesdir/no-api-side-effects-method
      API.makeRequestWithSideEffects(READ_COMMANDS.OPEN_GROUP_FEED, parameters),
    );
    return response?.feedPage;
  } catch (error) {
    Log.info('[Group] Could not read a page of the feed', false, {
      groupID,
      kind: getGroupErrorKind(error),
    });
    return undefined;
  }
}

/** Change the group's name or picture, or who may invite. Owner and admins. */
async function updateGroup(
  groupID: GroupID,
  changes: GroupChanges,
): Promise<void> {
  const {name} = changes;
  await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(SIDE_EFFECT_REQUEST_COMMANDS.UPDATE_GROUP, {
      groupID,
      ...changes,
      ...(name === undefined ? {} : {name: normalizeGroupName(name)}),
    }),
  );
}

/**
 * End the group for everyone, with its link and its invites. Owner only. Nothing
 * anybody logged is touched.
 */
async function deleteGroup(groupID: GroupID): Promise<void> {
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.DELETE_GROUP,
    {groupID},
  );
}

/**
 * The code of the group's link, made on first use. For the screen to hold: it's
 * never stored. Resolves with the code; `getGroupLink` makes the link of it.
 */
async function fetchGroupCode(groupID: GroupID): Promise<string> {
  const response = await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE,
      {groupID},
    ),
  );
  if (!response?.groupCode?.code) {
    throw new Error('Group code missing from the response');
  }
  return response.groupCode.code;
}

/**
 * Give the group a new link. The old one, and its QR code, stop working at
 * once. Owner and admins. Resolves with the new code.
 */
async function resetGroupCode(groupID: GroupID): Promise<string> {
  const response = await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.RESET_GROUP_CODE,
      {groupID},
    ),
  );
  if (!response?.groupCode?.code) {
    throw new Error('Group code missing from the response');
  }
  return response.groupCode.code;
}

/**
 * Start or stop comparing the user's month in this group. Starting is a consent
 * of its own (docs/groups.md, 6.3), so call it only from the button that says
 * what it shares.
 */
/**
 * Keep the offer to compare folded on a group's page, on this device only
 * (docs/groups.md, 6.3).
 */
function foldGroupMonthOffer(groupID: GroupID): void {
  Onyx.merge(ONYXKEYS.GROUP_MONTH_OFFERS_FOLDED, {[groupID]: true});
}

async function setGroupCompare(
  groupID: GroupID,
  isSharing: boolean,
): Promise<void> {
  await withGroupCheck(
    // eslint-disable-next-line rulesdir/no-api-side-effects-method
    API.makeRequestWithSideEffects(
      SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_COMPARE,
      {groupID, share: isSharing},
    ),
  );
  if (!isSharing) {
    foldGroupMonthOffer(groupID);
  }
}

/** Report a group, as a member or as somebody invited to it. */
async function reportGroup(
  groupID: GroupID,
  report: GroupReport,
): Promise<void> {
  const description = report.description?.trim();
  // eslint-disable-next-line rulesdir/no-api-side-effects-method
  await API.makeRequestWithSideEffects(
    SIDE_EFFECT_REQUEST_COMMANDS.REPORT_GROUP,
    {groupID, reason: report.reason, ...(description ? {description} : {})},
  );
}

export {
  deleteGroup,
  fetchGroupCode,
  fetchGroupFeedPage,
  foldGroupMonthOffer,
  getGroupErrorKind,
  isGroupMonthsFresh,
  noteGroupEntered,
  openGroup,
  openGroupMonths,
  refreshGroupList,
  reportGroup,
  resetGroupCode,
  setGroupCompare,
  updateGroup,
  withGroupCheck,
};
export type {GroupChanges, GroupErrorKind, GroupReport};
