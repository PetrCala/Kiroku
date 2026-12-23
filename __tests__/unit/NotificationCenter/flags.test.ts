import type * as Definitions from '@libs/NotificationCenter/definitions';
import {countNew, getNotificationList} from '@libs/NotificationCenter/list';
import type {FeatureFlag} from '@libs/FeatureFlags';
import CONST from '@src/CONST';

// No type has a flag of its own yet, so one is given to a real type here.
jest.mock('@libs/NotificationCenter/definitions', () => {
  const actual = jest.requireActual<typeof Definitions>(
    '@libs/NotificationCenter/definitions',
  );
  return {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- the module's shape
    __esModule: true,
    ...actual,
    default: (type: string) => {
      const definition = actual.default(type);
      return type === 'friend_via_invite_link' && definition
        ? {...definition, flag: 'SHARED_SESSIONS'}
        : definition;
    },
  };
});

const {TYPE} = CONST.NOTIFICATIONS;

function read(isOn: boolean) {
  const asked: FeatureFlag[] = [];
  const list = getNotificationList(
    {
      a: {
        id: 'a',
        type: TYPE.FRIEND_VIA_INVITE_LINK,
        created_at: 2,
        actor_id: 'ann',
      },
      b: {
        id: 'b',
        type: TYPE.FRIEND_REQUEST_ACCEPTED,
        created_at: 1,
        actor_id: 'ann',
      },
    },
    {
      waiting: [],
      blocked: undefined,
      isFlagEnabled: flag => {
        asked.push(flag);
        return isOn;
      },
      appVersion: '1.1.0',
      now: 10,
      isOffline: false,
      textContext: {
        translate: () => 'text',
        preferredLocale: CONST.LOCALES.EN,
        timezone: undefined,
      },
    },
  );
  return {
    ids: list.told.map(({record}) => record.id),
    count: countNew(list, 0),
    asked,
  };
}

it('ignores a type whose feature is off, in the list and in the number', () => {
  expect(read(false)).toEqual({
    ids: ['b'],
    count: 1,
    asked: ['SHARED_SESSIONS'],
  });
  expect(read(true)).toEqual({
    ids: ['a', 'b'],
    count: 2,
    asked: ['SHARED_SESSIONS'],
  });
});
