/**
 * @jest-environment node
 */
/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test mocks the API module the action under test calls */
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import {isGroupID} from '@libs/GroupUtils';
import * as Group from '@userActions/Group';
import * as GroupMembership from '@userActions/GroupMembership';
import type {Response} from '@src/types/onyx';

jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
}));

jest.mock('@userActions/Group', () => ({
  __esModule: true,
  noteGroupEntered: jest.fn(),
  withGroupCheck: jest.fn((request: Promise<unknown>) => request),
  withGroupExit: jest.fn(
    (_groupID: string, request: Promise<unknown>) => request,
  ),
}));

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);

const ID = '-Ngroup00000000000ab';

function answer(response: Partial<Response>): void {
  mockedRequest.mockResolvedValueOnce(response);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('getting into a group', () => {
  it('makes one with an id of its own, so trying again cannot make two', async () => {
    const groupID = GroupMembership.generateGroupID();
    expect(isGroupID(groupID)).toBe(true);
    answer({groupId: groupID});
    await expect(
      GroupMembership.createGroup({name: ' Pivaři ', icon: 'fox', groupID}),
    ).resolves.toBe(groupID);
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.CREATE_GROUP,
      {group_id: groupID, name: 'Pivaři', icon: 'fox'},
    );
    expect(Group.noteGroupEntered).toHaveBeenCalledTimes(1);
  });

  it('asks the public route for the name and the picture when signed out', async () => {
    const groupPreview = {name: 'Pivaři', icon: 'fox'};
    answer({groupPreview});
    await expect(
      GroupMembership.fetchGroupCodePreview('k7qx2mabcd', false),
    ).resolves.toBe(groupPreview);
    answer({groupPreview});
    await GroupMembership.fetchGroupCodePreview('k7qx2mabcd', true);
    expect(mockedRequest.mock.calls.map(([command]) => command)).toEqual([
      SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_CODE_PREVIEW,
      SIDE_EFFECT_REQUEST_COMMANDS.GET_GROUP_JOIN_PREVIEW,
    ]);
  });

  it('fails without the preview, instead of showing an empty screen', async () => {
    answer({});
    await expect(
      GroupMembership.fetchGroupCodePreview('k7qx2mabcd', true),
    ).rejects.toThrow();
    answer({});
    await expect(GroupMembership.fetchGroupInvitePreview(ID)).rejects.toThrow();
  });

  it('joins through a link and says which group it was', async () => {
    answer({groupId: ID});
    await expect(GroupMembership.joinGroup('k7qx2mabcd')).resolves.toBe(ID);
    expect(Group.noteGroupEntered).toHaveBeenCalledTimes(1);
    answer({});
    await expect(GroupMembership.joinGroup('k7qx2mabcd')).rejects.toThrow();
  });

  it('answers an invite, and only a yes gets the user in', async () => {
    answer({});
    await GroupMembership.respondToGroupInvite(ID, false);
    expect(Group.noteGroupEntered).not.toHaveBeenCalled();
    answer({groupId: ID});
    await GroupMembership.respondToGroupInvite(ID, true);
    expect(Group.noteGroupEntered).toHaveBeenCalledTimes(1);
    expect(mockedRequest.mock.calls).toEqual([
      [
        SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_GROUP_INVITE,
        {groupID: ID, accept: false},
      ],
      [
        SIDE_EFFECT_REQUEST_COMMANDS.RESPOND_GROUP_INVITE,
        {groupID: ID, accept: true},
      ],
    ]);
  });
});

describe('the people in it', () => {
  it('invites each friend once and says what came of it', async () => {
    const groupInvites = {a: 'invited', b: 'unable'} as const;
    answer({groupInvites});
    await expect(
      GroupMembership.inviteToGroup(ID, ['a', 'b', 'a']),
    ).resolves.toEqual(groupInvites);
    expect(mockedRequest).toHaveBeenCalledWith(
      SIDE_EFFECT_REQUEST_COMMANDS.INVITE_TO_GROUP,
      {groupID: ID, user_ids: ['a', 'b']},
    );
  });

  it('names who takes over only when the owner picked somebody', async () => {
    answer({});
    await GroupMembership.leaveGroup(ID);
    answer({});
    await GroupMembership.leaveGroup(ID, 'a');
    expect(mockedRequest.mock.calls.map(([, data]) => data)).toEqual([
      {groupID: ID},
      {groupID: ID, successor_id: 'a'},
    ]);
  });

  it('changes a role, hands over, removes and takes an invite back', async () => {
    mockedRequest.mockResolvedValue({});
    await GroupMembership.setGroupAdmin(ID, 'a', true);
    await GroupMembership.setGroupAdmin(ID, 'a', false);
    await GroupMembership.handOverGroup(ID, 'a');
    await GroupMembership.removeGroupMember(ID, 'a');
    await GroupMembership.withdrawGroupInvite(ID, 'a');
    const person = {groupID: ID, user_id: 'a'};
    expect(mockedRequest.mock.calls).toEqual([
      [SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_ROLE, {...person, role: 'admin'}],
      [
        SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_ROLE,
        {...person, role: 'member'},
      ],
      [SIDE_EFFECT_REQUEST_COMMANDS.SET_GROUP_ROLE, {...person, role: 'owner'}],
      [SIDE_EFFECT_REQUEST_COMMANDS.REMOVE_GROUP_MEMBER, person],
      [SIDE_EFFECT_REQUEST_COMMANDS.WITHDRAW_GROUP_INVITE, person],
    ]);
  });
});
