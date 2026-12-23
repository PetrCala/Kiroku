/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Inviting to a group (docs/groups.md, 4.4): the QR code and the link, who gets
 * to see them, and picking friends.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps} from 'react';
import {Share} from 'react-native';
import type {GroupState} from '@hooks/useGroup';
import {getGroupLink} from '@libs/GroupUtils';
import Navigation from '@libs/Navigation/Navigation';
import {copyToClipboard} from '@libs/StringUtilsKiroku';
import GroupInviteFriendsScreen from '@screens/Groups/GroupInviteFriendsScreen';
import GroupInviteScreen from '@screens/Groups/GroupInviteScreen';
import {fetchGroupCode} from '@userActions/Group';
import {inviteToGroup} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {UserData} from '@src/types/onyx';
import {buildGroup, GROUP_ID, KUBA, ME, TERKA} from '../../utils/groupFixtures';
import {buildGroupState} from '../../utils/groupScreenMocks';
import type {GroupScreenMocks as Mocks} from '../../utils/groupScreenMocks';

const EVA = 'eva';
const JAN = 'jan';
const CODE = 'k7qx2mabcd';

let mockAreGroupsEnabled = true;
let mockIsOffline = false;
let mockState: GroupState;
let mockUserData: Partial<UserData>;

function mockPart(name: keyof Mocks) {
  return jest.requireActual<Mocks>('../../utils/groupScreenMocks')[name];
}
jest.mock('@components/BottomActionBar', () => mockPart('frame'));
jest.mock('@components/Button', () => mockPart('button'));
jest.mock('@components/FixedFooter', () => mockPart('frame'));
jest.mock('@components/FlexibleLoadingIndicator', () => mockPart('nothing'));
jest.mock('@components/HeaderWithBackButton', () => mockPart('header'));
jest.mock('@components/Icon', () => mockPart('nothing'));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable', () => mockPart('pressable'));
jest.mock('@components/ProfileImage', () => mockPart('nothing'));
jest.mock('@components/ScreenWrapper', () => mockPart('frame'));
jest.mock('@components/SelectCircle', () => mockPart('nothing'));
jest.mock('@components/Social/SearchWindow', () => mockPart('nothing'));
jest.mock('@components/Social/UserOverviewSkeleton', () => mockPart('nothing'));
jest.mock('@components/FlatList', () => {
  const {FlatList} = jest.requireActual<{FlatList: unknown}>('react-native');
  return {__esModule: true, default: FlatList};
});
jest.mock('@components/Social/NoFriendInfo', () => mockPart('notFound'));
jest.mock('@components/QRCodePanel', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<{testID?: string; children: string}>;
  }>('react-native');
  return {
    __esModule: true,
    QR_PANEL_PADDING: 12,
    default: ({value, testID}: {value: string; testID?: string}) => (
      <Text testID={testID}>{value}</Text>
    ),
  };
});
jest.mock('@hooks/useLocalize', () => mockPart('localize'));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockPart('notFound'));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 393}),
}));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockAreGroupsEnabled,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useGroup', () => ({
  __esModule: true,
  default: () => mockState,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
jest.mock('@hooks/useFriendsData', () => ({
  __esModule: true,
  default: (friendIDs: string[]) => ({
    profileList: Object.fromEntries(
      friendIDs.map(id => [id, {display_name: id, photo_url: ''}]),
    ),
    userStatusList: {},
    isLoading: false,
  }),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));
jest.mock('@libs/StringUtilsKiroku', () => ({copyToClipboard: jest.fn()}));
jest.mock('@userActions/Group', () => ({
  getGroupErrorKind: (error: {kind: string}) => error.kind,
  fetchGroupCode: jest.fn(),
}));
jest.mock('@userActions/GroupMembership', () => ({inviteToGroup: jest.fn()}));

const mockedFetchCode = jest.mocked(fetchGroupCode);
const mockedInvite = jest.mocked(inviteToGroup);
const mockedCopy = jest.mocked(copyToClipboard);
const share = jest.spyOn(Share, 'share');

const PROPS = {
  route: {key: 'k', name: 'n', params: {groupID: GROUP_ID}},
  navigation: {},
} as unknown as ComponentProps<typeof GroupInviteScreen> &
  ComponentProps<typeof GroupInviteFriendsScreen>;

async function openInvite() {
  render(
    <GroupInviteScreen route={PROPS.route} navigation={PROPS.navigation} />,
  );
  await act(async () => {});
}
function openPicker() {
  return render(
    <GroupInviteFriendsScreen
      route={PROPS.route}
      navigation={PROPS.navigation}
    />,
  );
}
const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockAreGroupsEnabled = true;
  mockIsOffline = false;
  mockState = buildGroupState(buildGroup(), ME);
  mockUserData = {friends: {[KUBA]: true, [EVA]: true, [JAN]: true}};
  mockedFetchCode.mockResolvedValue(CODE);
  mockedInvite.mockResolvedValue({});
  share.mockResolvedValue({action: 'sharedAction'});
});

describe('the code and the link', () => {
  it('show for a member while everyone may invite', async () => {
    await openInvite();
    expect(mockedFetchCode).toHaveBeenCalledWith(GROUP_ID);
    expect(screen.getByTestId('group-invite-qr')).toHaveTextContent(
      getGroupLink(CODE),
    );
    expect(screen.getByTestId('group-invite-link')).toHaveTextContent(
      `app.kiroku.cz/g/${CODE}`,
    );
  });

  it('are for admins once only they may invite', async () => {
    mockState = buildGroupState(buildGroup({members_can_invite: false}), ME);
    await openInvite();
    expect(screen.getByTestId('group-not-allowed')).toHaveTextContent(
      'Only admins can invite people to this crew.',
    );
    expect(mockedFetchCode).not.toHaveBeenCalled();

    screen.unmount();
    mockState = buildGroupState(buildGroup({members_can_invite: false}), KUBA);
    await openInvite();
    expect(screen.getByTestId('group-invite-qr')).toBeTruthy();
  });

  it('are shared with the name of the group', async () => {
    await openInvite();
    await press('group-invite-share');
    expect(share).toHaveBeenCalledWith({
      message: `Join Pivaři on Kiroku: ${getGroupLink(CODE)}`,
    });
    expect(mockedCopy).not.toHaveBeenCalled();
  });

  it('are copied where there is no share sheet, but not after closing one', async () => {
    share.mockRejectedValueOnce(new Error('unsupported'));
    await openInvite();
    await press('group-invite-share');
    expect(mockedCopy).toHaveBeenCalledWith(getGroupLink(CODE));
    expect(screen.getByTestId('group-invite-share')).toHaveTextContent(
      'Link copied',
    );

    mockedCopy.mockClear();
    share.mockRejectedValueOnce({name: 'AbortError'});
    await press('group-invite-share');
    expect(mockedCopy).not.toHaveBeenCalled();
  });

  it('are copied from the row, which says so', async () => {
    await openInvite();
    await press('group-invite-copy');
    expect(mockedCopy).toHaveBeenCalledWith(getGroupLink(CODE));
    expect(screen.getByTestId('group-invite-link')).toHaveTextContent(
      'Link copied',
    );
    expect(screen.getByTestId('group-invite-share')).toHaveTextContent(
      'Share link',
    );
  });

  it('can be asked for again when they did not come', async () => {
    mockedFetchCode.mockRejectedValueOnce({kind: 'unknown'});
    await openInvite();
    expect(screen.getByTestId('group-invite-error')).toBeTruthy();
    expect(screen.getByTestId('group-invite-share')).toBeDisabled();

    await press('group-invite-retry');
    expect(screen.getByTestId('group-invite-qr')).toBeTruthy();
  });

  it('hide when the server no longer lets the user invite', async () => {
    mockedFetchCode.mockRejectedValue({kind: 'not_allowed'});
    await openInvite();
    expect(screen.getByTestId('group-invite-denied')).toBeTruthy();
    expect(screen.getByTestId('group-invite-pick-friends')).toBeDisabled();
  });

  it('wait for a connection', async () => {
    mockIsOffline = true;
    await openInvite();
    expect(screen.getByTestId('group-invite-offline')).toBeTruthy();
    expect(mockedFetchCode).not.toHaveBeenCalled();
  });

  it('lead to picking friends', async () => {
    await openInvite();
    await press('group-invite-pick-friends');
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.GROUP_INVITE_FRIENDS.getRoute(GROUP_ID),
    );
  });

  it('are not there with groups off', async () => {
    mockAreGroupsEnabled = false;
    await openInvite();
    expect(screen.getByTestId('not-found')).toBeTruthy();
    expect(mockedFetchCode).not.toHaveBeenCalled();
  });
});

describe('picking friends', () => {
  it('says who is in it or invited, and offers the rest', () => {
    mockState = buildGroupState(
      buildGroup({invites: {[JAN]: {invited_by: TERKA, invited_at: 1}}}),
      ME,
    );
    openPicker();
    expect(
      screen.getByTestId(`group-invite-friend-status-${KUBA}`),
    ).toHaveTextContent('In the crew');
    expect(
      screen.getByTestId(`group-invite-friend-status-${JAN}`),
    ).toHaveTextContent('Invited');
    expect(
      screen.queryByTestId(`group-invite-friend-status-${EVA}`),
    ).toBeNull();
    expect(screen.getByTestId('group-invite-friends-send')).toBeDisabled();
  });

  it('invites those who are picked, and says what came of it', async () => {
    mockedInvite.mockResolvedValue({
      [EVA]: CONST.SHARED_SESSION.INVITE_OUTCOME.INVITED,
      [JAN]: CONST.SHARED_SESSION.INVITE_OUTCOME.UNABLE,
    });
    openPicker();
    await press(`group-invite-friend-${EVA}`);
    await press(`group-invite-friend-${JAN}`);
    expect(screen.getByTestId('group-invite-friends-send')).toHaveTextContent(
      'Invite 2 friends',
    );
    await press('group-invite-friends-send');
    expect(mockedInvite).toHaveBeenCalledWith(GROUP_ID, [EVA, JAN]);
    expect(
      screen.getByTestId(`group-invite-friend-status-${JAN}`),
    ).toHaveTextContent("Can't be invited");
    expect(
      screen.getByTestId('group-invite-friends-message'),
    ).toHaveTextContent('1 invite sent');

    await press('group-invite-friends-send');
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('stops at the last free place', async () => {
    const members = Object.fromEntries(
      Array.from({length: CONST.GROUP.MAX_MEMBERS - 1}, (_, index) => [
        index === 0 ? ME : `m${index}`,
        {role: CONST.GROUP.ROLE.MEMBER, joined_at: index},
      ]),
    );
    mockState = buildGroupState(buildGroup({members}), ME);
    openPicker();
    await press(`group-invite-friend-${EVA}`);
    expect(
      screen.getByTestId('group-invite-friends-message'),
    ).toHaveTextContent('The crew has room for 1 more.');
    expect(screen.getByTestId(`group-invite-friend-${JAN}`)).toBeDisabled();
  });

  it('keeps the picks and says why when nothing went out', async () => {
    mockedInvite.mockRejectedValue({kind: 'full'});
    openPicker();
    await press(`group-invite-friend-${EVA}`);
    await press('group-invite-friends-send');
    expect(
      screen.getByTestId('group-invite-friends-message'),
    ).toHaveTextContent('The crew is full.');
    expect(screen.getByTestId('group-invite-friends-send')).toHaveTextContent(
      'Invite 1 friend',
    );
  });

  it('sends nothing without a connection', async () => {
    mockIsOffline = true;
    openPicker();
    await press(`group-invite-friend-${EVA}`);
    expect(screen.getByTestId('group-invite-friends-send')).toBeDisabled();
  });

  it('is not there with groups off', () => {
    mockAreGroupsEnabled = false;
    openPicker();
    expect(screen.getByTestId('not-found')).toBeTruthy();
  });
});
