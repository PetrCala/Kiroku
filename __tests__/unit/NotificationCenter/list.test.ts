import {
  countNew,
  getNotificationList,
  getSeenAt,
  getUnreportedSeenAt,
} from '@libs/NotificationCenter/list';
import type {NotificationListOptions} from '@libs/NotificationCenter/list';
import type {WaitingNotification} from '@libs/NotificationCenter/types';
import CONST from '@src/CONST';
import type {NotificationRecord} from '@src/types/onyx';

const {TYPE} = CONST.NOTIFICATIONS;
const NOW = 1_000_000;

let nextId = 0;
beforeEach(() => {
  nextId = 0;
});

function record(
  type: string,
  createdAt: number,
  rest: Partial<NotificationRecord> = {},
): NotificationRecord {
  nextId += 1;
  return {id: `n${nextId}`, type, created_at: createdAt, ...rest};
}

const accepted = (createdAt: number, actorID = 'ann') =>
  record(TYPE.FRIEND_REQUEST_ACCEPTED, createdAt, {actor_id: actorID});

const announcement = (
  createdAt: number,
  rest: Partial<NotificationRecord> = {},
) => record(TYPE.ANNOUNCEMENT, createdAt, {text: {en: 'News'}, ...rest});

function waitingRow(
  type: WaitingNotification['type'],
  subject: string,
  rest: Partial<WaitingNotification> = {},
): WaitingNotification {
  return {
    type,
    key: `${type}:${subject}`,
    actorID: subject,
    text: 'Asks for something',
    accept: {text: 'Yes', accessibilityLabel: 'Yes', onPress: jest.fn()},
    decline: {accessibilityLabel: 'No', onPress: jest.fn()},
    ...rest,
  };
}
const request = (userID: string, rest: Partial<WaitingNotification> = {}) =>
  waitingRow(TYPE.FRIEND_REQUEST_RECEIVED, userID, rest);

function getList(
  records: NotificationRecord[],
  options: Partial<NotificationListOptions> = {},
) {
  return getNotificationList(
    Object.fromEntries(records.map(item => [item.id, item])),
    {
      waiting: [],
      blocked: undefined,
      isFlagEnabled: () => true,
      appVersion: '1.1.0-3',
      now: NOW,
      isOffline: false,
      textContext: {
        translate: ((key: string) =>
          key) as NotificationListOptions['textContext']['translate'],
        preferredLocale: CONST.LOCALES.EN,
        timezone: undefined,
        dayStartHour: 0,
        groups: undefined,
      },
      ...options,
    },
  );
}

/** What the list shows, and how many the bell counts of it. */
function read(...args: Parameters<typeof getList>) {
  const list = getList(...args);
  return {
    waiting: list.waiting.map(({notification}) => notification.key),
    told: list.told.map(item => item.record.id),
    count: countNew(list, 0),
  };
}

describe('getNotificationList and countNew', () => {
  it('has nothing to show without any records', () => {
    const list = getNotificationList(undefined, {
      waiting: [],
      blocked: undefined,
      isFlagEnabled: () => true,
      appVersion: '1.1.0',
      now: NOW,
      isOffline: false,
      textContext: {
        translate: () => '',
        preferredLocale: CONST.LOCALES.EN,
        timezone: undefined,
        dayStartHour: 0,
        groups: undefined,
      },
    });
    expect(list).toEqual({waiting: [], told: []});
    expect(countNew(list, 0)).toBe(0);
  });

  it('puts the newest first, and keeps one order for the same moment', () => {
    const records = [
      accepted(100),
      accepted(300),
      accepted(200),
      accepted(300),
    ];
    expect(read(records).told).toEqual(['n4', 'n2', 'n3', 'n1']);
    expect(read([...records].reverse()).told).toEqual(['n4', 'n2', 'n3', 'n1']);
  });

  it('counts only what came after the list was last opened', () => {
    const list = getList([accepted(100), accepted(200), accepted(300)]);
    expect(countNew(list, 0)).toBe(3);
    expect(countNew(list, 199)).toBe(2);
    expect(countNew(list, 200)).toBe(1);
    expect(countNew(list, 300)).toBe(0);
  });

  it('leaves out a type this build does not know', () => {
    expect(
      read([
        record('from_the_future', 100, {actor_id: 'ann'}),
        // Not a type either, though every object has one of these.
        record('toString', 100, {actor_id: 'ann'}),
      ]),
    ).toEqual({waiting: [], told: [], count: 0});
  });

  it('leaves out a person the user has blocked, in both kinds of row', () => {
    const blocked = {bob: true} as NotificationListOptions['blocked'];
    const result = read(
      [
        accepted(100, 'ann'),
        accepted(100, 'bob'),
        record(TYPE.FRIEND_REQUEST_RECEIVED, 100, {
          actor_id: 'bob',
          key: 'friend_request_received:bob',
        }),
      ],
      {waiting: [request('bob')], blocked},
    );
    expect(result).toEqual({waiting: [], told: ['n1'], count: 1});
  });

  it('leaves out an announcement that ran out', () => {
    const records = [
      announcement(100, {expires_at: NOW}),
      announcement(100, {expires_at: NOW + 1}),
    ];
    expect(read(records)).toEqual({waiting: [], told: ['n2'], count: 1});
  });

  it.each([
    ['1.1.0', '1.1.0-3', true],
    ['1.1', '1.1.0-3', true],
    ['1.0.9', '1.1.0-3', true],
    ['1.1.1', '1.1.0-3', false],
    ['1.10.0', '1.9.0-1', false],
    ['not a version', '1.1.0-3', true],
  ])(
    'with min_version %s on %s, shows the announcement: %s',
    (minVersion, appVersion, isShown) => {
      const result = read([announcement(100, {min_version: minVersion})], {
        appVersion,
      });
      expect(result.told).toHaveLength(isShown ? 1 : 0);
      expect(result.count).toBe(isShown ? 1 : 0);
    },
  );

  it('leaves out a record without what its row needs', () => {
    expect(
      read([
        record(TYPE.FRIEND_REQUEST_ACCEPTED, 100),
        record(TYPE.SESSION_AUTO_CLOSED, 100, {params: {sessionId: 's1'}}),
        announcement(100, {text: undefined}),
      ]),
    ).toEqual({waiting: [], told: [], count: 0});
  });

  describe('what waits for an answer', () => {
    const received = (createdAt: number, userID: string) =>
      record(TYPE.FRIEND_REQUEST_RECEIVED, createdAt, {
        actor_id: userID,
        key: `friend_request_received:${userID}`,
      });

    it('comes from the pending data, counted by its record', () => {
      const records = [received(100, 'ann'), received(300, 'bob')];
      const list = getList(records, {
        waiting: [request('ann'), request('bob')],
      });
      expect(list.told).toEqual([]);
      expect(list.waiting.map(({notification}) => notification.key)).toEqual([
        'friend_request_received:bob',
        'friend_request_received:ann',
      ]);
      expect(countNew(list, 0)).toBe(2);
      expect(countNew(list, 200)).toBe(1);
    });

    it('has the newest friend request first, one without a record last', () => {
      const invite = (id: string) => waitingRow(TYPE.SESSION_INVITE, id);
      const inviteRecord = (createdAt: number, id: string) =>
        record(TYPE.SESSION_INVITE, createdAt, {
          actor_id: 'x',
          key: `session_invite:${id}`,
        });
      expect(
        read(
          [
            received(100, 'ann'),
            received(300, 'cat'),
            received(200, 'dan'),
            inviteRecord(50, 's1'),
            inviteRecord(400, 's2'),
          ],
          {
            // The invites come in an order of their own, and keep it.
            waiting: [
              invite('s1'),
              invite('s2'),
              ...['ann', 'bob', 'cat', 'dan'].map(userID => request(userID)),
            ],
          },
        ).waiting,
      ).toEqual([
        'session_invite:s1',
        'session_invite:s2',
        'friend_request_received:cat',
        'friend_request_received:dan',
        'friend_request_received:ann',
        'friend_request_received:bob',
      ]);
    });

    it('is not counted once it was answered, though its record is here', () => {
      expect(
        read([received(100, 'ann'), received(100, 'bob')], {
          waiting: [request('bob')],
        }),
      ).toEqual({
        waiting: ['friend_request_received:bob'],
        told: [],
        count: 1,
      });
    });

    it('is shown without a record, and not counted', () => {
      expect(read([], {waiting: [request('ann')]})).toEqual({
        waiting: ['friend_request_received:ann'],
        told: [],
        count: 0,
      });
    });

    it('is counted once when it has two records, by the newer one', () => {
      const list = getList([received(300, 'ann'), received(100, 'ann')], {
        waiting: [request('ann')],
      });
      expect(countNew(list, 0)).toBe(1);
      expect(countNew(list, 200)).toBe(1);
      expect(countNew(list, 300)).toBe(0);
    });

    it('leaves when declined online, and is back if that fails', () => {
      const waiting = [
        request('ann', {
          pendingAction: CONST.RED_BRICK_ROAD_PENDING_ACTION.DELETE,
        }),
      ];
      const records = [received(100, 'ann')];
      expect(read(records, {waiting}).waiting).toEqual([]);
      expect(read(records, {waiting}).count).toBe(0);
      // Offline it stays, struck through, until the server knows.
      expect(read(records, {waiting, isOffline: true}).waiting).toHaveLength(1);
      const failed = [{...waiting[0], errors: {refused: 'No'}}];
      expect(read(records, {waiting: failed}).waiting).toHaveLength(1);
    });
  });
});

describe('getSeenAt', () => {
  it('takes the later of the server and the device', () => {
    expect(getSeenAt(undefined, undefined)).toBe(0);
    expect(getSeenAt({items: {}, seen_at: 5}, undefined)).toBe(5);
    expect(getSeenAt({items: {}, seen_at: 5}, 7)).toBe(7);
    expect(getSeenAt({items: {}, seen_at: 9}, 7)).toBe(9);
  });
});

describe('getUnreportedSeenAt', () => {
  const items = (...records: NotificationRecord[]) =>
    Object.fromEntries(records.map(item => [item.id, item]));

  it('is the newest record held, also one that has no row', () => {
    const held = items(accepted(100), record('from_the_future', 300));
    expect(getUnreportedSeenAt(held, 0)).toBe(300);
    expect(getUnreportedSeenAt(held, 299)).toBe(300);
  });

  it('is nothing when that is known already, or there is no record', () => {
    expect(getUnreportedSeenAt(items(accepted(100)), 100)).toBeUndefined();
    expect(getUnreportedSeenAt(items(accepted(100)), 200)).toBeUndefined();
    expect(getUnreportedSeenAt({}, 0)).toBeUndefined();
    expect(getUnreportedSeenAt(undefined, 0)).toBeUndefined();
  });
});
