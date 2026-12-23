import {
  getFeedItemId,
  getFriendFeedItems,
  getNewFeedItems,
  getNextFeedSource,
  getOwnFeedItems,
  mergeSessionFeed,
} from '@libs/SessionFeed';
import type {SessionFeedItem} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import type {DrinkingSession, FeedItem, SessionFeedData} from '@src/types/onyx';

const ME = 'me';

function own(
  sessionId: string,
  start: number,
  session: Partial<DrinkingSession> = {},
): SessionFeedItem {
  return {
    ownerID: ME,
    sessionId,
    session: {start_time: start, ...session},
    isOwn: true,
  };
}

function friends(
  sessionId: string,
  start: number,
  ownerID = 'ann',
): SessionFeedItem {
  return {
    ownerID,
    sessionId,
    session: {start_time: start},
    isOwn: false,
  };
}

function wireItem(
  ownerID: string,
  sessionId: string,
  session: Partial<FeedItem['session']> = {},
): FeedItem {
  return {
    owner_uid: ownerID,
    session_id: sessionId,
    session: {start_time: 1000, ...session},
  };
}

function wireFeed(...items: FeedItem[]): SessionFeedData {
  return {
    items: Object.fromEntries(
      items.map(item => [getFeedItemId(item.owner_uid, item.session_id), item]),
    ),
  };
}

const ids = (items: SessionFeedItem[]) => items.map(item => item.sessionId);
const complete = (items: SessionFeedItem[]) => ({
  items,
  hasMore: false,
  floor: undefined,
});

describe('getOwnFeedItems', () => {
  it('sorts newest first and leaves out sessions without a start', () => {
    const items = getOwnFeedItems(
      {
        old: {start_time: 1000},
        broken: {},
        recent: {start_time: 3000},
      } as unknown as Record<string, DrinkingSession>,
      ME,
    );
    expect(ids(items)).toEqual(['recent', 'old']);
    expect(items[0]).toMatchObject({ownerID: ME, isOwn: true});
  });

  it('has nothing for a user with no sessions', () => {
    expect(getOwnFeedItems(undefined, ME)).toEqual([]);
    expect(getOwnFeedItems(null, ME)).toEqual([]);
  });
});

describe('getFriendFeedItems', () => {
  it('drops somebody unfriended or blocked since the last read', () => {
    const feed = wireFeed(wireItem('ann', 's1'), wireItem('bob', 's2'));
    expect(ids(getFriendFeedItems(feed, ['ann']))).toEqual(['s1']);
    expect(getFriendFeedItems(feed, [])).toEqual([]);
  });

  it('fills in the owner the server leaves out of drinks and photos', () => {
    const feed = wireFeed(
      wireItem('ann', 's1', {
        entries: {e1: {ts: 1500, key: 'beer', count: 2}},
        photos: {
          p1: {
            path: 'a/b',
            w: 4,
            h: 3,
            added_at: 5,
            url: 'https://photos.example.test/p1',
            expires_at: 99,
          },
        },
      }),
    );
    const [{session}] = getFriendFeedItems(feed, ['ann']);
    expect(session.entries?.e1).toMatchObject({
      key: 'beer',
      count: 2,
      author_uid: 'ann',
      target_uid: 'ann',
    });
    expect(session.photos?.p1).toMatchObject({
      path: 'a/b',
      added_by: 'ann',
      url: 'https://photos.example.test/p1',
    });
  });

  it("passes a photo's card-size file on as the feed sent it, and makes none up", () => {
    const card = {
      path: 'a/card/b.webp',
      w: 960,
      h: 720,
      url: 'https://photos.example.test/card/p1',
    };
    const photo = {
      path: 'a/b',
      w: 1080,
      h: 810,
      added_at: 5,
      url: 'https://photos.example.test/p1',
      expires_at: 99,
    };
    const feed = wireFeed(
      wireItem('ann', 's1', {photos: {p1: {...photo, card}, p2: photo}}),
    );
    const [{session}] = getFriendFeedItems(feed, ['ann']);
    expect(session.photos?.p1.card).toEqual(card);
    expect(session.photos?.p2).not.toHaveProperty('card');
  });

  it('hands out the same session object while the item is the same', () => {
    const feed = wireFeed(wireItem('ann', 's1'));
    const [first] = getFriendFeedItems(feed, ['ann']);
    const [second] = getFriendFeedItems({...feed}, ['ann', 'bob']);
    expect(second.session).toBe(first.session);
  });
});

describe('mergeSessionFeed', () => {
  it('sorts both sources into one list by start', () => {
    const items = mergeSessionFeed(
      complete([own('o2', 4000), own('o1', 1000)]),
      complete([friends('f2', 3000), friends('f1', 2000, 'bob')]),
    );
    expect(ids(items)).toEqual(['o2', 'f2', 'f1', 'o1']);
  });

  it('breaks a tie by session id, so the order never flickers', () => {
    const items = mergeSessionFeed(
      complete([own('b', 1000)]),
      complete([friends('c', 1000), friends('a', 1000)]),
    );
    expect(ids(items)).toEqual(['c', 'b', 'a']);
  });

  it('shows a shared session once, as your own if you were there', () => {
    const items = mergeSessionFeed(
      complete([own('shared', 1000)]),
      complete([
        friends('shared', 1000),
        friends('theirs', 900, 'ann'),
        friends('theirs', 900, 'bob'),
      ]),
    );
    expect(ids(items)).toEqual(['shared', 'theirs']);
    expect(items[0].isOwn).toBe(true);
  });

  it('leaves your running session to the live card', () => {
    const items = mergeSessionFeed(
      complete([own('running', 5000, {ongoing: true}), own('done', 1000)]),
      complete([friends('f1', 2000)]),
    );
    expect(ids(items)).toEqual(['f1', 'done']);
  });

  it('holds your sessions back below what is loaded of your friends', () => {
    const oldestFriend = friends('f1', 2000);
    const items = mergeSessionFeed(
      complete([own('o2', 3000), own('o1', 1000)]),
      {
        items: [oldestFriend],
        hasMore: true,
        floor: oldestFriend,
      },
    );
    expect(ids(items)).toEqual(['o2', 'f1']);
  });

  it('holds friends back below what is loaded of yours', () => {
    const items = mergeSessionFeed(
      {items: [own('o1', 2000)], hasMore: true, floor: 2000},
      complete([friends('f2', 3000), friends('f1', 1000)]),
    );
    expect(ids(items)).toEqual(['f2', 'o1']);
  });

  describe("on a group's page, where your own only stand between friends'", () => {
    const merge = (
      ownItems: SessionFeedItem[],
      friendItems: SessionFeedItem[],
      hasMoreFriends = false,
    ) =>
      ids(
        mergeSessionFeed(
          complete(ownItems),
          {
            items: friendItems,
            hasMore: hasMoreFriends,
            floor: friendItems.at(-1),
          },
          true,
        ),
      );

    it("has none that's older than the oldest one of a friend", () => {
      expect(
        merge(
          [own('o3', 5000), own('o2', 2500), own('o1', 1000)],
          [friends('f2', 3000), friends('f1', 2000)],
        ),
      ).toEqual(['o3', 'f2', 'o2', 'f1']);
    });

    it('has none at all without one of a friend', () => {
      expect(merge([own('o1', 1000)], [])).toEqual([]);
    });

    it('only grows at its end when older pages of friends come in', () => {
      const mine = [own('o3', 5000), own('o2', 2500), own('o1', 1000)];
      const first = merge(mine, [friends('f2', 3000)], true);
      const second = merge(
        mine,
        [friends('f2', 3000), friends('f1', 500)],
        false,
      );
      expect(first).toEqual(['o3', 'f2']);
      expect(second).toEqual(['o3', 'f2', 'o2', 'o1', 'f1']);
      expect(second.slice(0, first.length)).toEqual(first);
    });

    it('keeps the last shared session, whoever joined it first', () => {
      expect(merge([own('s', 1000)], [friends('s', 1000)])).toEqual(['s']);
      expect(merge([own('s', 900)], [friends('s', 1000)])).toEqual(['s']);
      expect(merge([own('s', 1100)], [friends('s', 1000)])).toEqual(['s']);
    });
  });

  it('shows nothing of yours before the first page of friends is in', () => {
    expect(
      mergeSessionFeed(complete([own('o1', 2000)]), {
        items: [],
        hasMore: true,
        floor: undefined,
      }),
    ).toEqual([]);
  });
});

describe('getNextFeedSource', () => {
  const friendsDownTo = (start: number) => ({
    items: [],
    hasMore: true,
    floor: friends('f', start),
  });
  const ownDownTo = (start: number) => ({
    items: [],
    hasMore: true,
    floor: start,
  });

  it('reads the source that ends higher up, which holds the other back', () => {
    expect(getNextFeedSource(ownDownTo(3000), friendsDownTo(2000))).toBe('own');
    expect(getNextFeedSource(ownDownTo(1000), friendsDownTo(2000))).toBe(
      'friends',
    );
  });

  it('reads the only one that has more', () => {
    expect(getNextFeedSource(complete([]), friendsDownTo(2000))).toBe(
      'friends',
    );
    expect(getNextFeedSource(ownDownTo(1000), complete([]))).toBe('own');
  });

  it('is done when neither has', () => {
    expect(getNextFeedSource(complete([]), complete([]))).toBeUndefined();
  });
});

describe('getNewFeedItems', () => {
  const items = [
    friends('s3', 3000, 'bob'),
    friends('s2', 2000, 'ann'),
    friends('s1', 1000, 'bob'),
  ];

  it('counts what has never been on screen, whatever its date', () => {
    const seen = {[getFeedItemId('ann', 's2')]: 1};
    expect(getNewFeedItems(items, seen)).toEqual({
      count: 2,
      isWholePage: false,
      ownerIDs: ['bob'],
    });
  });

  it('calls nothing new while there is no record', () => {
    expect(getNewFeedItems(items, undefined).count).toBe(0);
  });

  it('looks at the first page only, and says when all of it is new', () => {
    const many = Array.from(
      {length: CONST.SESSION_FEED_PAGE_SIZE + 5},
      (_, index) => friends(`s${index}`, 9000 - index),
    );
    expect(getNewFeedItems(many, {})).toMatchObject({
      count: CONST.SESSION_FEED_PAGE_SIZE,
      isWholePage: true,
    });
  });
});
