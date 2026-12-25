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
import {shareRead, withGroupCheck} from './Group';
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
 * Counts the times somebody's statistics went away, which is how the server
 * takes a row off every phone. An answer that was asked for before it can still
 * have it.
 */
let removedCount = 0;
Onyx.connectWithoutView({
  key: ONYXKEYS.COLLECTION.GROUP_STATISTICS,
  waitForCollectionCallback: true,
  callback: value => {
    const statistics: typeof storedStatistics = value ?? {};
    if (Object.keys(storedStatistics).some(key => !statistics[key])) {
      removedCount += 1;
    }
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

function getEarliest(...days: Array<string | undefined>): string | undefined {
  return days
    .filter(day => day !== undefined)
    .sort()
    .at(0);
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
 * Ask for a group's statistics, and note when they came. Like the month
 * (`openGroupMonths`), it's given up at a sign-out, and asked for once more when
 * somebody's row went away meanwhile.
 */
async function readGroupStatistics(
  groupID: GroupID,
  userID: UserID | undefined,
  firstDay: string,
): Promise<void> {
  const readKey = getReadKey(groupID, userID);
  const storedKey =
    `${ONYXKEYS.COLLECTION.GROUP_STATISTICS}${groupID}` as const;
  if (getCurrentUserID() !== userID) {
    // Signed out while this one waited for another.
    wantedSince.delete(readKey);
    return;
  }
  // As far back as whoever waits for this read wants, and never less far than
  // what it replaces: somebody can be looking at the oldest day of that.
  const since =
    getEarliest(
      firstDay,
      wantedSince.get(readKey),
      storedStatistics[storedKey]?.since,
    ) ?? firstDay;
  wantedSince.delete(readKey);
  askedSince.set(readKey, since);
  const removedBefore = removedCount;
  const response = await withGroupCheck(
    HttpUtils.untilSignOut(
      // eslint-disable-next-line rulesdir/no-api-side-effects-method
      API.makeRequestWithSideEffects(READ_COMMANDS.OPEN_GROUP_STATISTICS, {
        groupID,
        since,
      }),
    ),
  );
  if (getCurrentUserID() !== userID) {
    return;
  }
  if (removedCount !== removedBefore) {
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
    wantedSince.set(
      readKey,
      getEarliest(since, wantedSince.get(readKey)) ?? since,
    );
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
