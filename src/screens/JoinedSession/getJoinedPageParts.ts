import getFeedPerson from '@components/SessionFeed/getFeedPerson';
import type {FeedPerson} from '@components/SessionFeed/getFeedPerson';
import type {JoinedStranger} from '@hooks/useJoinedEntries';
import {getJoinedPeople} from '@libs/JoinedSessionUtils';
import type {SessionFeedItem} from '@libs/SessionFeed';
import {isSessionLive} from '@libs/SessionNumbers';
import type {JoinedSession, Preferences, UserDataList} from '@src/types/onyx';
import type {Timestamp, UserID} from '@src/types/onyx/OnyxCommon';

type JoinedStanding = {
  /** Whether they're still out */
  isLive: boolean;

  /** When they ended theirs, if that is known */
  endedAt?: Timestamp;
};

/** Somebody with a session on the page. */
type JoinedPart = JoinedStanding & {person: FeedPerson};

/** Somebody without one. Where they stand is the link's to say, if it's here. */
type JoinedOther = JoinedStranger & {standing?: JoinedStanding};

/** What the link says of somebody, which only somebody in it has. */
function getMemberStanding(
  joined: JoinedSession | undefined,
  userID: UserID,
): JoinedStanding | undefined {
  const person = getJoinedPeople(joined).find(other => other.userID === userID);
  if (!person) {
    return undefined;
  }
  const {ended_at: endedAt} = person.member;
  return {isLive: !endedAt, ...(endedAt && {endedAt})};
}

/**
 * The user's own session first, then whoever is still out, then who has ended,
 * within each in the feed's order. Never by units.
 */
function getJoinedPageParts(
  items: SessionFeedItem[],
  joined: JoinedSession | undefined,
  userDataList: UserDataList | undefined,
  ownPreferences: Preferences | undefined,
  now: number,
): JoinedPart[] {
  const parts = items.map((item): JoinedPart => {
    const {session, ownerID} = item;
    // An end can get here with the link before it does with the session.
    const linkEnd = getMemberStanding(joined, ownerID)?.endedAt;
    const endedAt = linkEnd ?? session.end_time;
    return {
      person: getFeedPerson(item, userDataList, ownPreferences),
      isLive: linkEnd === undefined && isSessionLive(session, now),
      ...(endedAt !== undefined && {endedAt}),
    };
  });
  const getPlace = ({person, isLive}: JoinedPart) => {
    if (person.item.isOwn) {
      return 0;
    }
    return isLive ? 1 : 2;
  };
  return parts.sort((a, b) => getPlace(a) - getPlace(b));
}

/** Who else was there: whoever is still out first, and by name. */
function getJoinedPageOthers(
  others: JoinedStranger[],
  joined: JoinedSession | undefined,
): JoinedOther[] {
  return others
    .map(other => ({
      ...other,
      standing: getMemberStanding(joined, other.userID),
    }))
    .sort(
      (a, b) =>
        Number(!!b.standing?.isLive) - Number(!!a.standing?.isLive) ||
        a.profile.display_name.localeCompare(b.profile.display_name),
    );
}

export default getJoinedPageParts;
export {getJoinedPageOthers};
export type {JoinedOther, JoinedPart};
