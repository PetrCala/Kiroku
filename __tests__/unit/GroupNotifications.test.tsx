/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** What the three notifications about groups say and open (docs/groups.md, 7). */
import {act, renderHook} from '@testing-library/react-native';
import useWaitingGroupInvites from '@hooks/useWaitingNotifications/useWaitingGroupInvites';
import Navigation from '@libs/Navigation/Navigation';
import {NOTIFICATION_DEFINITIONS} from '@libs/NotificationCenter/definitions';
import type {NotificationTextContext} from '@libs/NotificationCenter/types';
import {respondToGroupInvite} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import type {NotificationRecord} from '@src/types/onyx';
import {buildGroupListItem, GROUP_ID, KUBA} from '../utils/groupFixtures';

const {GROUP_INVITE, GROUP_MEMBER_JOINED, GROUP_ROLE_CHANGED} =
  CONST.NOTIFICATIONS.TYPE;

let mockInvites: Array<Record<string, unknown>> = [];

jest.mock('@hooks/useGroupList', () => ({
  __esModule: true,
  default: () => ({groups: [], invites: mockInvites, isLoaded: true}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@userActions/GroupMembership', () => ({
  __esModule: true,
  respondToGroupInvite: jest.fn(),
}));

const translate = ((key: string, params?: Record<string, unknown>) =>
  `${key}:${JSON.stringify(params)}`) as NotificationTextContext['translate'];

function context(
  groups: NotificationTextContext['groups'] = {
    [GROUP_ID]: buildGroupListItem({name: 'Today'}),
  },
): NotificationTextContext {
  return {
    translate,
    preferredLocale: 'en',
    timezone: 'Europe/Prague',
    dayStartHour: 0,
    groups,
  };
}

function record(
  type: NotificationRecord['type'],
  params: NotificationRecord['params'] = {},
): NotificationRecord {
  return {
    id: 'n1',
    type,
    created_at: 1,
    actor_id: KUBA,
    params: {groupId: GROUP_ID, groupName: 'Then', ...params},
  };
}

describe('the rows about a group', () => {
  it('are there only with groups on', () => {
    [GROUP_INVITE, GROUP_MEMBER_JOINED, GROUP_ROLE_CHANGED].forEach(type => {
      expect(NOTIFICATION_DEFINITIONS[type].flag).toBe('GROUPS');
    });
    expect(NOTIFICATION_DEFINITIONS[GROUP_INVITE].isWaiting).toBe(true);
  });

  it('say that somebody joined, with the name of today, and open the group', () => {
    const {getText, getRoute} = NOTIFICATION_DEFINITIONS[GROUP_MEMBER_JOINED];
    const joined = record(GROUP_MEMBER_JOINED);
    expect(getText(joined, context())).toBe(
      'notificationCenter.text.groupMemberJoined:{"groupName":"Today"}',
    );
    expect(getRoute?.(joined)).toBe(`groups/${GROUP_ID}`);
  });

  it('use the name of then until the list is here', () => {
    const {getText} = NOTIFICATION_DEFINITIONS[GROUP_MEMBER_JOINED];
    const unloaded = {...context(), groups: undefined};
    expect(getText(record(GROUP_MEMBER_JOINED), unloaded)).toContain('Then');
  });

  it('go when the user is not in the group any more', () => {
    const joined = NOTIFICATION_DEFINITIONS[GROUP_MEMBER_JOINED];
    const changed = NOTIFICATION_DEFINITIONS[GROUP_ROLE_CHANGED];
    expect(
      joined.getText(record(GROUP_MEMBER_JOINED), context({})),
    ).toBeUndefined();
    expect(
      changed.getText(record(GROUP_ROLE_CHANGED, {role: 'admin'}), context({})),
    ).toBeUndefined();
  });

  it.each([
    ['admin', 'notificationCenter.text.groupAdmin:{"groupName":"Today"}'],
    ['owner', 'notificationCenter.text.groupOwner:{"groupName":"Today"}'],
    ['member', undefined],
    ['something_new', undefined],
  ])('say what the user became: %s', (role, text) => {
    const {getText} = NOTIFICATION_DEFINITIONS[GROUP_ROLE_CHANGED];
    expect(getText(record(GROUP_ROLE_CHANGED, {role}), context())).toBe(text);
  });
});

describe('the invites that wait', () => {
  const mockedRespond = jest.mocked(respondToGroupInvite);
  const render = () => renderHook(() => useWaitingGroupInvites()).result;

  beforeEach(() => {
    jest.clearAllMocks();
    mockInvites = [
      {
        groupID: GROUP_ID,
        name: 'Pivaři',
        icon: 'fox',
        invited_by: KUBA,
        invited_at: 1,
      },
    ];
  });

  it('are none without an invite', () => {
    mockInvites = [];
    expect(render().current).toEqual([]);
  });

  it('open the screen that says what joining shows, and never join by themselves', () => {
    const [row] = render().current;
    expect(row).toMatchObject({
      type: GROUP_INVITE,
      actorID: KUBA,
      text: 'notificationCenter.text.groupInvite:{"groupName":"Pivaři"}',
      route: `groups/${GROUP_ID}/invited`,
      // Only the no needs the server.
      needsNetwork: true,
      accept: {needsNetwork: false},
    });
    row?.accept?.onPress();
    expect(Navigation.navigate).toHaveBeenCalledWith(
      `groups/${GROUP_ID}/invited`,
    );
    expect(mockedRespond).not.toHaveBeenCalled();
  });

  it('are dimmed while a no is on its way', async () => {
    let finish = () => {};
    mockedRespond.mockReturnValue(
      new Promise<void>(resolve => {
        finish = resolve;
      }),
    );
    const result = render();
    act(() => result.current[0]?.decline?.onPress());
    expect(mockedRespond).toHaveBeenCalledWith(GROUP_ID, false);
    expect(result.current[0]?.pendingAction).toBe('delete');
    await act(async () => finish());
    expect(result.current[0]?.pendingAction).toBeUndefined();
    expect(result.current[0]?.errors).toBeUndefined();
  });

  it('are each dimmed for as long as their own no is on its way', async () => {
    mockInvites = [
      ...mockInvites,
      {...mockInvites[0], groupID: '-Ngroup00000000000cd', name: 'Práce'},
    ];
    const finish: Array<() => void> = [];
    mockedRespond.mockImplementation(
      () =>
        new Promise<void>(resolve => {
          finish.push(resolve);
        }),
    );
    const result = render();
    const pending = () => result.current.map(row => row.pendingAction);
    act(() => result.current[0]?.decline?.onPress());
    act(() => result.current[1]?.decline?.onPress());
    expect(pending()).toEqual(['delete', 'delete']);
    await act(async () => finish[0]?.());
    expect(pending()).toEqual([undefined, 'delete']);
    await act(async () => finish[1]?.());
    expect(pending()).toEqual([undefined, undefined]);
  });

  it('say when the no did not arrive, until that is dismissed', async () => {
    mockedRespond.mockRejectedValue(new Error('boom'));
    const result = render();
    await act(async () => result.current[0]?.decline?.onPress());
    expect(result.current[0]?.pendingAction).toBeUndefined();
    expect(result.current[0]?.errors).toBeTruthy();
    act(() => result.current[0]?.onDismissErrors?.());
    expect(result.current[0]?.errors).toBeUndefined();
  });
});
