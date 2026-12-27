import getJoinedPageParts, {
  getJoinedPageOthers,
} from '@components/JoinedSession/getJoinedPageParts';
import type {
  JoinedOther,
  JoinedPart,
} from '@components/JoinedSession/getJoinedPageParts';
import type {JoinedRow} from '@hooks/useJoinedRows';
import type {SessionFeedItem} from '@libs/SessionFeed';
import type {JoinedSession, Preferences, UserDataList} from '@src/types/onyx';

/** Somebody on the card. Without a part their numbers aren't here yet. */
type PersonOnTab = {row: JoinedRow; part?: JoinedPart};

type EveryoneOnTab = {
  own: JoinedPart | undefined;

  /** Whoever is still out first, then who has ended */
  people: PersonOnTab[];

  /** Whose session the user can't see */
  others: JoinedOther[];
};

/**
 * Who is on the "Everyone" tab and where: a row each, as on the page of the same
 * sessions, and under them the people without one.
 *
 * @param ownItem - the user's own session as it is on the screen
 */
function getEveryoneOnTab(
  ownItem: SessionFeedItem,
  rows: JoinedRow[],
  joined: JoinedSession,
  userDataList: UserDataList | undefined,
  ownPreferences: Preferences | undefined,
  now: number,
): EveryoneOnTab {
  // Without the owner's factors their drinks add up to nothing.
  const items = rows.flatMap(({item, userID}) =>
    item && userDataList?.[userID]?.preferences?.drinks_to_units ? [item] : [],
  );
  const parts = getJoinedPageParts(
    [ownItem, ...items],
    joined,
    userDataList,
    ownPreferences,
    now,
  );
  const people = rows
    .filter(row => !row.isHidden)
    .map(row => ({
      row,
      part: parts.find(({person}) => person.item.ownerID === row.userID),
    }));
  // An end can get here with the session before it does with the link.
  const isOut = ({row, part}: PersonOnTab) => part?.isLive ?? row.isLive;
  const strangers = rows
    .filter(row => row.isHidden)
    .map(({userID, name, photoURL}) => ({
      userID,
      profile: {display_name: name, photo_url: photoURL ?? ''},
    }));

  return {
    own: parts.find(({person}) => person.item.isOwn),
    people: people.sort((a, b) => Number(isOut(b)) - Number(isOut(a))),
    others: getJoinedPageOthers(strangers, joined),
  };
}

export default getEveryoneOnTab;
export type {EveryoneOnTab, PersonOnTab};
