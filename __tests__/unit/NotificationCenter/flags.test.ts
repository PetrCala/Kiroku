import {countNew, getNotificationList} from '@libs/NotificationCenter/list';
import type {FeatureFlag} from '@libs/FeatureFlags';
import CONST from '@src/CONST';

const {TYPE} = CONST.NOTIFICATIONS;

function read(isOn: boolean) {
  const asked: FeatureFlag[] = [];
  const list = getNotificationList(
    {
      a: {
        id: 'a',
        type: TYPE.GROUP_MEMBER_JOINED,
        created_at: 2,
        actor_id: 'ann',
        params: {groupId: 'g1', groupName: 'Pivaři'},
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
        dayStartHour: 0,
        groups: undefined,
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
  expect(read(false)).toEqual({ids: ['b'], count: 1, asked: ['GROUPS']});
  expect(read(true)).toEqual({ids: ['a', 'b'], count: 2, asked: ['GROUPS']});
});
