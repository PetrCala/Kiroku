/**
 * Sessions had together as one entry of the feed (docs/joined-sessions.md, 6),
 * and the feed without any of them, which has to stay what it was.
 */
import {
  getFeedEntryItems,
  getFeedEntryKey,
  getFeedItemId,
  getFriendFeedItems,
  getFriendsFloor,
  getJoinedParts,
  getNewFeedItems,
  getOwnFeedItems,
  isJoinedFeedItem,
  mergeFeedEntries,
  mergeSessionFeed,
} from '@libs/SessionFeed';
import type {
  FeedEntry,
  FriendsSource,
  OwnSource,
  SessionFeedItem,
} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';

const ME = 'me';
const LINK = '-Link';

function own(
  sessionId: string,
  start: number,
  joinedID?: string,
  session: Partial<DrinkingSession> = {},
): SessionFeedItem {
  return {
    ownerID: ME,
    sessionId,
    session: {start_time: start, ...session},
    isOwn: true,
    ...(joinedID && {joinedID}),
  };
}

/** A friend's session, named after them unless it's one of several. */
function friend(
  ownerID: string,
  start: number,
  joinedID?: string,
  sessionId = `s-${ownerID}`,
): SessionFeedItem {
  return {
    ownerID,
    sessionId,
    session: {start_time: start},
    isOwn: false,
    ...(joinedID && {joinedID}),
  };
}

const newestFirst = (items: SessionFeedItem[]) =>
  [...items].sort((a, b) => b.session.start_time - a.session.start_time);

const complete = (items: SessionFeedItem[]) => ({
  items: newestFirst(items),
  hasMore: false,
  floor: undefined,
});

/** Friends' sessions as far as they're loaded, with more below. */
function friendsSoFar(items: SessionFeedItem[]): FriendsSource {
  const sorted = newestFirst(items);
  return {items: sorted, hasMore: true, floor: getFriendsFloor(sorted)};
}

/** An entry as text: a session's owner, or the owners in a joint one. */
const read = (entries: FeedEntry[]) =>
  entries.map(entry =>
    isJoinedFeedItem(entry)
      ? entry.parts.map(({ownerID}) => ownerID).join('+')
      : entry.ownerID,
  );

describe('a joint entry', () => {
  it('has the own session first, then the others as they started', () => {
    const entries = mergeFeedEntries(
      complete([own('mine', 300, LINK)]),
      complete([
        friend('late', 400, LINK),
        friend('early', 100, LINK),
        // The same start, as sessions entered afterwards often have.
        friend('b', 200, LINK),
        friend('a', 200, LINK),
      ]),
    );
    expect(read(entries)).toEqual(['me+early+a+b+late']);
    expect(entries[0]).toMatchObject({joinedID: LINK});
  });

  it('stands where its latest started session would', () => {
    const friends = [
      friend('ann', 500, LINK),
      friend('bob', 100, LINK),
      friend('newer', 600),
      friend('between', 300),
      friend('older', 50),
    ];
    expect(read(mergeFeedEntries(complete([]), complete(friends)))).toEqual([
      'newer',
      'bob+ann',
      'between',
      'older',
    ]);
    // The user's own can be the latest.
    expect(
      read(
        mergeFeedEntries(complete([own('mine', 700, LINK)]), complete(friends)),
      ),
    ).toEqual(['me+bob+ann', 'newer', 'between', 'older']);
  });

  it('is an ordinary card while there is one session of it to see', () => {
    const item = friend('ann', 100, LINK);
    const [entry] = mergeFeedEntries(complete([]), complete([item]));
    expect(entry).toBe(item);
    expect(isJoinedFeedItem(entry)).toBe(false);
  });

  it('is without the own session while that is running', () => {
    const running = own('mine', 200, LINK, {ongoing: true});
    const [ann, bob] = [friend('ann', 100, LINK), friend('bob', 150, LINK)];
    expect(
      read(mergeFeedEntries(complete([running]), complete([ann]))),
    ).toEqual(['ann']);
    expect(
      read(mergeFeedEntries(complete([running]), complete([ann, bob]))),
    ).toEqual(['ann+bob']);
  });

  it('keeps links apart', () => {
    expect(
      read(
        mergeFeedEntries(
          complete([own('o1', 400, 'A'), own('o2', 100, 'B')]),
          complete([
            friend('ann', 300, 'A', 'x'),
            friend('ann', 200, 'B', 'y'),
          ]),
        ),
      ),
    ).toEqual(['me+ann', 'me+ann']);
  });

  it('gives its sessions back one by one', () => {
    const mine = own('mine', 300, LINK);
    const ann = friend('ann', 100, LINK);
    const [entry] = mergeFeedEntries(complete([mine]), complete([ann]));
    expect(getFeedEntryItems(entry)).toEqual([mine, ann]);
    expect(getFeedEntryItems(ann)).toEqual([ann]);
  });
});

describe('a session of a joint entry that loads later', () => {
  const ann = friend('ann', 500, LINK);
  const cat = friend('cat', 300);
  const mine = own('mine', 100, LINK);

  it('joins the entry where it stands, under the key it had', () => {
    const before = mergeFeedEntries(
      {items: [], hasMore: true, floor: 200},
      complete([ann, cat]),
    );
    const after = mergeFeedEntries(
      {items: [mine], hasMore: true, floor: 100},
      complete([ann, cat]),
    );
    expect(read(before)).toEqual(['ann', 'cat']);
    expect(read(after)).toEqual(['me+ann', 'cat']);
    expect(after.map(getFeedEntryKey)).toEqual(before.map(getFeedEntryKey));
  });

  it('leaves every other card the key it always had', () => {
    expect(getFeedEntryKey(cat)).toBe(getFeedItemId('cat', 's-cat'));
    const keys = mergeFeedEntries(complete([mine]), complete([ann, cat])).map(
      getFeedEntryKey,
    );
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('how far down the feed goes', () => {
  it('goes by the latest session of each entry, not by what came with it', () => {
    const page = newestFirst([
      friend('ann', 500, LINK),
      // Came along with Ann's, from far below the page.
      friend('bob', 50, LINK),
      friend('cat', 400),
    ]);
    expect(getFriendsFloor(page)?.ownerID).toBe('cat');
    expect(
      read(
        mergeFeedEntries(
          complete([own('o1', 450), own('o2', 200)]),
          friendsSoFar(page),
        ),
      ),
    ).toEqual(['bob+ann', 'me', 'cat']);
  });

  it('is the last session when none were had together', () => {
    expect(getFriendsFloor([friend('a', 3), friend('b', 2)])?.ownerID).toBe(
      'b',
    );
    expect(getFriendsFloor([])).toBeUndefined();
  });

  it('shows an entry whole once its latest session can be shown', () => {
    const friends = friendsSoFar([friend('ann', 100, LINK), friend('bob', 90)]);
    // Above what's loaded of friends: shown, though Ann's is at the very end.
    expect(
      read(mergeFeedEntries(complete([own('mine', 300, LINK)]), friends)),
    ).toEqual(['me+ann', 'bob']);
    // Her session is the latest and waits for the own ones down there.
    expect(
      read(
        mergeFeedEntries(
          {items: [own('mine', 300)], hasMore: true, floor: 300},
          friends,
        ),
      ),
    ).toEqual(['me']);
  });
});

describe('what is new from friends', () => {
  const seen = (...items: SessionFeedItem[]) =>
    Object.fromEntries(
      items.map(item => [getFeedItemId(item.ownerID, item.sessionId), 1]),
    );
  const ann = friend('ann', 500, LINK);
  const bob = friend('bob', 100, LINK);
  const cat = friend('cat', 300);

  it('counts a joint entry once, as its latest started', () => {
    expect(getNewFeedItems([ann, cat, bob], {})).toEqual({
      count: 2,
      isWholePage: false,
      ownerIDs: ['ann', 'cat'],
    });
  });

  it('goes by the latest started alone', () => {
    // An older one that came to it since makes nothing new.
    expect(getNewFeedItems([ann, cat, bob], seen(ann, cat)).count).toBe(0);
    // Somebody who started later does.
    expect(getNewFeedItems([ann, cat, bob], seen(bob, cat))).toMatchObject({
      count: 1,
      ownerIDs: ['ann'],
    });
  });

  it('knows a whole new page when some of it was had together', () => {
    const page = Array.from({length: CONST.SESSION_FEED_PAGE_SIZE}, (_, i) =>
      friend(`f${i}`, 1000 - i, i < 3 ? LINK : undefined),
    );
    expect(getNewFeedItems(page, {})).toMatchObject({
      count: CONST.SESSION_FEED_PAGE_SIZE - 2,
      isWholePage: true,
    });
    expect(getNewFeedItems(page, seen(page[9])).isWholePage).toBe(false);
    expect(getNewFeedItems(page.slice(1), {}).isWholePage).toBe(false);
  });
});

describe('the sessions of one link', () => {
  it('are in the order of the card, the running own one too', () => {
    const mine = own('mine', 300, undefined, {ongoing: true});
    const parts = getJoinedParts(LINK, mine, [
      friend('late', 400, LINK),
      friend('stranger', 200, '-Other'),
      friend('nobody', 150),
      friend('early', 100, LINK),
    ]);
    expect(parts.map(({ownerID}) => ownerID)).toEqual(['me', 'early', 'late']);
    expect(parts[0].joinedID).toBe(LINK);
    expect(getJoinedParts(LINK, undefined, [])).toEqual([]);
  });
});

describe('the feed without joined sessions', () => {
  const linked = {
    s1: {start_time: 1000, joined_id: LINK} as DrinkingSession,
  };
  const feed = {
    items: {
      [getFeedItemId('ann', 's2')]: {
        owner_uid: 'ann',
        session_id: 's2',
        session: {start_time: 900},
        joined_id: LINK,
      },
    },
  };

  it('takes no notice of a link that is there anyway', () => {
    const mine = getOwnFeedItems(linked, ME);
    const anns = getFriendFeedItems(feed, ['ann']);
    expect([...mine, ...anns].some(item => 'joinedID' in item)).toBe(false);
    expect(read(mergeFeedEntries(complete(mine), complete(anns)))).toEqual([
      'me',
      'ann',
    ]);
  });

  it('reads the link once they are on', () => {
    const mine = getOwnFeedItems(linked, ME, true);
    const anns = getFriendFeedItems(feed, ['ann'], true);
    expect(read(mergeFeedEntries(complete(mine), complete(anns)))).toEqual([
      'me+ann',
    ]);
  });

  /** The feed as it was put together before there were joint entries. */
  function mergeBefore(
    ownSource: OwnSource,
    friends: FriendsSource,
  ): SessionFeedItem[] {
    const compare = (a: SessionFeedItem, b: SessionFeedItem) => {
      const byText = (x: string, y: string) => {
        if (x === y) {
          return 0;
        }
        return x < y ? 1 : -1;
      };
      return (
        b.session.start_time - a.session.start_time ||
        byText(a.sessionId, b.sessionId) ||
        byText(a.ownerID, b.ownerID)
      );
    };
    const {floor: friendsFloor} = friends;
    const {floor: ownFloor} = ownSource;
    const ownItems = ownSource.items.filter(
      item =>
        !friends.hasMore ||
        (friendsFloor !== undefined && compare(item, friendsFloor) <= 0),
    );
    const ownIds = new Set(ownSource.items.map(item => item.sessionId));
    const friendIds = new Set<string>();
    const friendItems = friends.items.filter(item => {
      if (
        ownIds.has(item.sessionId) ||
        friendIds.has(item.sessionId) ||
        (ownSource.hasMore &&
          (ownFloor === undefined || item.session.start_time < ownFloor))
      ) {
        return false;
      }
      friendIds.add(item.sessionId);
      return true;
    });
    return [
      ...ownItems.filter(item => !item.session.ongoing),
      ...friendItems,
    ].sort(compare);
  }

  it('is exactly what it was, whatever is loaded', () => {
    // A small generator with a fixed seed, so a failure can be run again.
    let state = 7;
    const random = (limit: number) => {
      state = (state * 48271) % 2147483647;
      return state % limit;
    };
    const list = <T>(make: (index: number) => T) =>
      Array.from({length: random(9)}, (_, index) => make(index));

    for (let run = 0; run < 2000; run++) {
      const ownItems = getOwnFeedItems(
        Object.fromEntries(
          list(i => [
            `s${i}`,
            {start_time: random(12), ongoing: random(6) === 0},
          ]),
        ),
        ME,
      );
      const items = Object.fromEntries(
        list(i => {
          const owner = `f${random(4)}`;
          // Now and then one the user was in as well, or two friends were.
          const session = random(3) === 0 ? `s${random(9)}` : `t${i}`;
          return [
            getFeedItemId(owner, session),
            {
              owner_uid: owner,
              session_id: session,
              session: {start_time: random(12)},
              ...(random(2) === 0 && {joined_id: LINK}),
            },
          ];
        }),
      );
      const friendItems = getFriendFeedItems({items}, ['f0', 'f1', 'f2', 'f3']);
      expect(getFriendsFloor(friendItems)).toBe(friendItems.at(-1));

      const ownSource: OwnSource = {
        items: ownItems,
        hasMore: random(2) === 0,
        floor: random(4) === 0 ? undefined : random(12),
      };
      const friends: FriendsSource = {
        items: friendItems,
        hasMore: random(2) === 0,
        floor: friendItems.at(-1),
      };
      const before = mergeBefore(ownSource, friends);
      expect(mergeFeedEntries(ownSource, friends)).toEqual(before);
      expect(mergeSessionFeed(ownSource, friends)).toEqual(before);
      expect(before.map(getFeedEntryKey)).toEqual(
        before.map(item => getFeedItemId(item.ownerID, item.sessionId)),
      );
    }
  });
});
