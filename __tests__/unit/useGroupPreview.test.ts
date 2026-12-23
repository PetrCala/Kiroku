/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The screen a link and an invite open (docs/groups.md, 4.5): what it loads, and
 * how the link lives through sign-up.
 */
import {act, renderHook} from '@testing-library/react-native';
import useGroupLinkStash from '@hooks/useGroupLinkStash';
import useGroupPreview from '@hooks/useGroupPreview';
import * as FriendInvite from '@userActions/FriendInvite';
import * as GroupMembership from '@userActions/GroupMembership';
import {GROUP_ID} from '../utils/groupFixtures';

const CODE = 'k7qx2mabcd';
const PREVIEW = {name: 'Pivaři', icon: 'fox', member_count: 7};

let mockIsEnabled = true;
let mockIsOffline = false;
let mockPendingInvite: unknown;

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: () => [mockPendingInvite, {status: 'loaded'}],
  };
});
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  getGroupErrorKind: jest.fn((error: {kind: string}) => error.kind),
}));
jest.mock('@userActions/GroupMembership', () => ({
  __esModule: true,
  fetchGroupCodePreview: jest.fn(),
  fetchGroupInvitePreview: jest.fn(),
}));
jest.mock('@userActions/FriendInvite', () => ({
  __esModule: true,
  stashPendingInvite: jest.fn(),
  clearPendingInvite: jest.fn(),
}));

const mockedCode = jest.mocked(GroupMembership.fetchGroupCodePreview);
const mockedInvite = jest.mocked(GroupMembership.fetchGroupInvitePreview);

beforeEach(() => {
  jest.clearAllMocks();
  mockIsEnabled = true;
  mockIsOffline = false;
  mockPendingInvite = undefined;
  mockedCode.mockResolvedValue(PREVIEW);
  mockedInvite.mockResolvedValue(PREVIEW);
});

describe('useGroupPreview', () => {
  type Target = Parameters<typeof useGroupPreview>[0];
  async function render(target: Target) {
    const hook = renderHook(() => useGroupPreview(target));
    await act(async () => {});
    return hook;
  }

  it('loads what is behind a link, for whoever is looking', async () => {
    const {result} = await render({code: CODE, isSignedIn: false});
    expect(result.current.preview).toEqual(PREVIEW);
    expect(mockedCode).toHaveBeenCalledWith(CODE, false);
    await render({code: CODE, isSignedIn: true});
    expect(mockedCode).toHaveBeenLastCalledWith(CODE, true);
  });

  it('loads what the user is invited to', async () => {
    const {result} = await render({
      invitedToGroupID: GROUP_ID,
      isSignedIn: true,
    });
    expect(result.current.preview).toEqual(PREVIEW);
    expect(mockedInvite).toHaveBeenCalledWith(GROUP_ID);
    expect(mockedCode).not.toHaveBeenCalled();
  });

  it('says why it did not load, and tries again when asked', async () => {
    mockedCode.mockRejectedValueOnce({kind: 'not_found'});
    const {result} = await render({code: CODE, isSignedIn: true});
    expect(result.current).toMatchObject({
      preview: undefined,
      errorKind: 'not_found',
    });
    await act(async () => result.current.retry());
    expect(result.current).toMatchObject({
      preview: PREVIEW,
      errorKind: undefined,
    });
  });

  it('waits for the connection', async () => {
    mockIsOffline = true;
    const {result, rerender} = await render({code: CODE, isSignedIn: true});
    expect(result.current).toMatchObject({preview: undefined, isOffline: true});
    expect(mockedCode).not.toHaveBeenCalled();
    mockIsOffline = false;
    rerender({});
    await act(async () => {});
    expect(result.current.preview).toEqual(PREVIEW);
  });

  it('asks for nothing with groups off, or with nothing to ask about', async () => {
    await render({isSignedIn: true});
    await render({invitedToGroupID: GROUP_ID, isSignedIn: false});
    mockIsEnabled = false;
    await render({code: CODE, isSignedIn: true});
    expect(mockedCode).not.toHaveBeenCalled();
    expect(mockedInvite).not.toHaveBeenCalled();
  });
});

describe('useGroupLinkStash', () => {
  const render = (code: string | undefined, isSignedIn: boolean) =>
    renderHook(() => useGroupLinkStash(code, isSignedIn));

  it('keeps the link of somebody who is not signed in', () => {
    render(CODE, false);
    expect(FriendInvite.stashPendingInvite).toHaveBeenCalledWith(CODE, 'group');
  });

  it('keeps nothing without a code, signed in, or with groups off', () => {
    render(undefined, false);
    render(CODE, true);
    mockIsEnabled = false;
    render(CODE, false);
    expect(FriendInvite.stashPendingInvite).not.toHaveBeenCalled();
  });

  it('forgets the link once the user is here with it', () => {
    mockPendingInvite = {code: CODE, kind: 'group', createdAt: 1};
    render(CODE, true);
    expect(FriendInvite.clearPendingInvite).toHaveBeenCalledTimes(1);
  });

  it('leaves the stash of another link alone', () => {
    [
      {code: 'another234', kind: 'group', createdAt: 1},
      {code: CODE, kind: 'session', createdAt: 1},
      {code: CODE, createdAt: 1},
    ].forEach(pending => {
      mockPendingInvite = pending;
      render(CODE, true);
    });
    expect(FriendInvite.clearPendingInvite).not.toHaveBeenCalled();
  });
});
