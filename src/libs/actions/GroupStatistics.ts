import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {READ_COMMANDS} from '@libs/API/types';
import {getFirebaseAuth} from '@libs/Firebase/FirebaseApp';
import {isGroupStatisticsEnabled} from '@libs/GroupUtils';
import HttpUtils from '@libs/HttpUtils';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  GroupID,
  GroupStatistics,
  GroupStatisticsView,
} from '@src/types/onyx';
import type {UserID} from '@src/types/onyx/OnyxCommon';
import {getGroupErrorKind, shareRead, withGroupCheck} from './Group';
import type {SharedRead} from './Group';

/**
 * Comparing statistics in a group (docs/group-statistics.md): reading what
 * there is to compare. What the user shares is set with `setGroupCompare`
 * (`Group`), where the errors are read too (`getGroupErrorKind`).
 *
 * Days are written as `YYYY-MM-DD` here, so the earlier one sorts first.
 */

let storedStatistics: Record<string, GroupStatistics | undefined> = {};
/**
 * Counts by key the times the statistics of a group went away, which is how the
 * server takes a row off every phone. An answer that was asked for before it can
 * still have it.
 *
 * Onyx doesn't report a removal of what isn't there, so one that comes during
 * the first read of a group isn't counted. The server looks at who shares what
 * again after it has read everybody's days, so that leaves only the time an
 * answer is on its way back, and the next read puts it right.
 */
const removedCounts: Record<string, number> = {};
Onyx.connectWithoutView({
  key: ONYXKEYS.COLLECTION.GROUP_STATISTICS,
  waitForCollectionCallback: true,
  callback: value => {
    const statistics: typeof storedStatistics = value ?? {};
    Object.keys(storedStatistics)
      .filter(key => storedStatistics[key] && !statistics[key])
      .forEach(key => {
        removedCounts[key] = (removedCounts[key] ?? 0) + 1;
      });
    storedStatistics = statistics;
  },
});

/** The reads on their way, by user and group. */
const reads = new Map<string, SharedRead<void>>();

/** The first day that the last read asked for, by user and group. */
const askedSince = new Map<string, string>();

/** The first day that the next read has to ask for, by user and group. */
const wantedSince = new Map<string, string>();

/**
 * When each group was last read, and from which day on. Forgotten with the
 * user.
 */
let lastReads: {
  userID: UserID | undefined;
  byGroup: Map<GroupID, {at: number; since: string}>;
} = {userID: undefined, byGroup: new Map()};

function getCurrentUserID(): UserID | undefined {
  return getFirebaseAuth().currentUser?.uid;
}

function getReadKey(groupID: GroupID, userID: UserID | undefined): string {
  return `${userID}_${groupID}`;
}

function getStoredKey(
  groupID: GroupID,
): `${typeof ONYXKEYS.COLLECTION.GROUP_STATISTICS}${GroupID}` {
  return `${ONYXKEYS.COLLECTION.GROUP_STATISTICS}${groupID}`;
}

function getEarliest(day: string, other: string | undefined): string {
  return other !== undefined && other < day ? other : day;
}

/**
 * Whether a group's statistics were read in the last ten minutes, and from
 * `since` on when that's given. It goes by what was asked for and not by what
 * came: asking again wouldn't bring more.
 */
function isGroupStatisticsFresh(groupID: GroupID, since?: string): boolean {
  const lastRead =
    lastReads.userID === getCurrentUserID()
      ? lastReads.byGroup.get(groupID)
      : undefined;
  return (
    !!lastRead &&
    Date.now() - lastRead.at < CONST.GROUP.STATISTICS_REFRESH_INTERVAL &&
    (since === undefined || lastRead.since <= since)
  );
}

/**
 * Take a group's statistics off this device, and forget that they were read:
 * they have somebody in them who isn't to be seen any more.
 */
function forgetGroupStatistics(groupID: GroupID): void {
  const storedKey = getStoredKey(groupID);
  lastReads.byGroup.delete(groupID);
  // Onyx reports this a moment later. By then it's known here, so it doesn't
  // count as one more removal by the server.
  storedStatistics = {...storedStatistics, [storedKey]: undefined};
  Onyx.set(storedKey, null);
}

/**
 * Ask for a group's statistics, and note when they came. Like the month
 * (`openGroupMonths`), it's given up at a sign-out, and asked for once more when
 * somebody's row went away meanwhile.
 *
 * An answer is on the device before anything here sees it. So one that can have
 * a row too many is taken away at once, and not when there's a better one, which
 * may never come.
 */
async function readGroupStatistics(
  groupID: GroupID,
  userID: UserID | undefined,
  firstDay: string,
): Promise<void> {
  const readKey = getReadKey(groupID, userID);
  const storedKey = getStoredKey(groupID);
  if (getCurrentUserID() !== userID) {
    // Signed out while this one waited for another.
    wantedSince.delete(readKey);
    return;
  }
  // As far back as whoever waits for this read wants. It can be less far than
  // what it replaces: every day costs the server a read, so older ones are asked
  // for again once somebody goes back to them.
  const since = getEarliest(firstDay, wantedSince.get(readKey));
  wantedSince.delete(readKey);
  askedSince.set(readKey, since);
  const removedBefore = removedCounts[storedKey];
  const response = await withGroupCheck(
    HttpUtils.untilSignOut(
      // eslint-disable-next-line rulesdir/no-api-side-effects-method
      API.makeRequestWithSideEffects(READ_COMMANDS.OPEN_GROUP_STATISTICS, {
        groupID,
        since,
      }),
    ),
  ).catch((error: unknown) => {
    if (getGroupErrorKind(error) === 'not_sharing') {
      // They stopped somewhere else, and this device hasn't heard of it.
      forgetGroupStatistics(groupID);
    }
    throw error;
  });
  if (getCurrentUserID() !== userID) {
    return;
  }
  if (removedCounts[storedKey] !== removedBefore) {
    forgetGroupStatistics(groupID);
    await readGroupStatistics(groupID, userID, since);
    return;
  }
  if (!response?.onyxData?.some(({key}) => key === storedKey)) {
    // Not a read to call fresh: the screen would wait for it for ever.
    throw new Error('Group statistics missing from the response');
  }
  if (lastReads.userID !== userID) {
    lastReads = {userID, byGroup: new Map()};
  }
  lastReads.byGroup.set(groupID, {at: Date.now(), since});
}

/**
 * Read the statistics of a group's people from `since` (`YYYY-MM-DD`) on into
 * `groupStatistics_<id>`. Only for somebody who compares theirs; for anybody
 * else it's a `not_sharing`.
 *
 * There's one read of a group at a time, so an answer can't arrive after a later
 * one. Whoever asks while a read is on its way shares it if it goes back far
 * enough. Otherwise one more follows, as far back as anybody wants by then.
 */
function openGroupStatistics(groupID: GroupID, since: string): Promise<void> {
  if (!isGroupStatisticsEnabled()) {
    return Promise.resolve();
  }
  const userID = getCurrentUserID();
  const readKey = getReadKey(groupID, userID);
  const isOnItsWay = reads.has(readKey);
  const isDeeper = since < (askedSince.get(readKey) ?? '');
  if (isOnItsWay && isDeeper) {
    wantedSince.set(readKey, getEarliest(since, wantedSince.get(readKey)));
  }
  return shareRead(
    reads,
    readKey,
    () => readGroupStatistics(groupID, userID, since),
    isDeeper,
  );
}

/**
 * Remember the kind of period and the figure the user chose, on this device
 * only, for all groups together.
 */
function setGroupStatisticsView(view: GroupStatisticsView): void {
  Onyx.merge(ONYXKEYS.GROUP_STATISTICS_VIEW, view);
}

export {isGroupStatisticsFresh, openGroupStatistics, setGroupStatisticsView};
