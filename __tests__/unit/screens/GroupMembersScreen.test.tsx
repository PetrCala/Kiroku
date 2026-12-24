/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The people in a group (docs/groups.md, 4.6 and 5.2): who's listed and as what,
 * whose profile opens, what each role may do to whom, and the pending invites.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps} from 'react';
import type {GroupState} from '@hooks/useGroup';
import Navigation from '@libs/Navigation/Navigation';
import GroupMembersScreen from '@screens/Groups/GroupMembersScreen';
import {blockUser} from '@userActions/Block';
import {acceptFriendRequest, sendFriendRequest} from '@userActions/Friends';
import {
  removeGroupMember,
  setGroupAdmin,
  withdrawGroupInvite,
} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {Group, UserData} from '@src/types/onyx';
import {
  ADAM,
  buildGroup,
  GROUP_ID,
  KUBA,
  ME,
  TERKA,
} from '../../utils/groupFixtures';
import {buildGroupState} from '../../utils/groupScreenMocks';
import type {GroupScreenMocks as Mocks} from '../../utils/groupScreenMocks';

const {OWNER, ADMIN, MEMBER} = CONST.GROUP.ROLE;
const EVA = 'eva';

let mockAreGroupsEnabled = true;
let mockIsOffline = false;
let mockState: GroupState;
let mockUserData: Partial<UserData>;

function mockPart(name: keyof Mocks) {
  return jest.requireActual<Mocks>('../../utils/groupScreenMocks')[name];
}
jest.mock('@components/Button', () => mockPart('button'));
jest.mock('@components/ConfirmModal', () => mockPart('confirmModal'));
jest.mock('@components/FlexibleLoadingIndicator', () => mockPart('nothing'));
jest.mock('@components/HeaderWithBackButton', () => mockPart('header'));
jest.mock('@components/Icon', () => mockPart('nothing'));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/PopoverMenu', () => mockPart('popoverMenu'));
jest.mock('@components/Pressable', () => mockPart('pressable'));
jest.mock('@components/ProfileImage', () => mockPart('nothing'));
jest.mock('@components/ScreenWrapper', () => mockPart('frame'));
jest.mock('@components/Skeleton', () => mockPart('nothing'));
jest.mock('@components/Social/FriendOfflineFeedback', () => mockPart('frame'));
jest.mock('@components/Section', () => {
  const {Text, View} =
    jest.requireActual<
      Record<'Text' | 'View', React.ComponentType<{children?: React.ReactNode}>>
    >('react-native');
  return {
    __esModule: true,
    default: ({
      title,
      children,
    }: {
      title: string;
      children?: React.ReactNode;
    }) => (
      <View>
        <Text>{title}</Text>
        {children}
      </View>
    ),
  };
});
jest.mock('@hooks/useLocalize', () => mockPart('localize'));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockPart('notFound'));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 800}),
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
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));
jest.mock('@userActions/Block', () => ({blockUser: jest.fn()}));
jest.mock('@userActions/Friends', () => ({
  acceptFriendRequest: jest.fn(),
  sendFriendRequest: jest.fn(),
}));
jest.mock('@userActions/Group', () => ({
  getGroupErrorKind: (error: {kind: string}) => error.kind,
}));
jest.mock('@userActions/GroupMembership', () => ({
  removeGroupMember: jest.fn(),
  setGroupAdmin: jest.fn(),
  withdrawGroupInvite: jest.fn(),
}));

const mockedRemove = jest.mocked(removeGroupMember);
const mockedSetAdmin = jest.mocked(setGroupAdmin);
const mockedWithdraw = jest.mocked(withdrawGroupInvite);

const PROPS = {
  route: {key: 'k', name: 'n', params: {groupID: GROUP_ID}},
  navigation: {},
} as unknown as ComponentProps<typeof GroupMembersScreen>;

const element = () => (
  <GroupMembersScreen route={PROPS.route} navigation={PROPS.navigation} />
);
/** The screen as `userID` sees it. */
function openAs(userID: string, group: Group = buildGroup()) {
  mockState = buildGroupState(group, userID);
  return render(element());
}
const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
const choose = (label: string) =>
  act(async () => {
    fireEvent.press(screen.getByRole('menuitem', {name: label}));
  });
const getMenu = () =>
  screen
    .getAllByRole('menuitem')
    .map(item => String(item.props.accessibilityLabel));
/** ME is an admin here, and so is Terka. */
const buildGroupWithAdmins = () =>
  buildGroup({
    members: {
      [KUBA]: {role: OWNER, joined_at: 1},
      [TERKA]: {role: ADMIN, joined_at: 2},
      [ADAM]: {role: MEMBER, joined_at: 3},
      [ME]: {role: ADMIN, joined_at: 4},
    },
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockAreGroupsEnabled = true;
  mockIsOffline = false;
  mockUserData = {friends: {[KUBA]: true, [TERKA]: true}};
  mockedRemove.mockResolvedValue(undefined);
  mockedSetAdmin.mockResolvedValue(undefined);
  mockedWithdraw.mockResolvedValue(undefined);
});

describe('the list', () => {
  it('has the user first, then the owner, the admins and the rest', () => {
    openAs(ME, buildGroupWithAdmins());
    expect(screen.getByText('4 people')).toBeTruthy();
    const rows = screen
      .getAllByTestId(/^group-member-(me|kuba|terka|adam)$/)
      .map(row => String(row.props.testID));
    expect(rows).toEqual([
      'group-member-me',
      'group-member-kuba',
      'group-member-terka',
      'group-member-adam',
    ]);
    expect(screen.getByTestId('group-member-role-me')).toHaveTextContent(
      'You · Admin',
    );
    expect(screen.getByTestId('group-member-role-kuba')).toHaveTextContent(
      'Owner',
    );
    expect(screen.queryByTestId('group-member-role-adam')).toBeNull();
    expect(screen.getAllByTestId('session-host-crown')).toHaveLength(1);
  });

  it('opens the profile of a friend, and nothing for anybody else', async () => {
    openAs(ME);
    await press(`group-member-open-${KUBA}`);
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.PROFILE.getRoute(KUBA),
    );
    expect(screen.queryByTestId(`group-member-open-${ADAM}`)).toBeNull();
    expect(screen.queryByTestId(`group-member-open-${ME}`)).toBeNull();
    expect(screen.queryByTestId(`group-member-menu-${ME}`)).toBeNull();
  });

  it('befriends somebody met here, whichever of them asked first', async () => {
    const {rerender} = openAs(ME);
    await press(`group-member-add-${ADAM}`);
    expect(sendFriendRequest).toHaveBeenCalledWith(ADAM);

    mockUserData = {
      ...mockUserData,
      friend_requests: {[ADAM]: CONST.FRIEND_REQUEST_STATUS.SENT},
    };
    rerender(element());
    expect(
      screen.getByTestId(`group-member-requested-${ADAM}`),
    ).toHaveTextContent('Request sent');

    mockUserData = {
      ...mockUserData,
      friend_requests: {[ADAM]: CONST.FRIEND_REQUEST_STATUS.RECEIVED},
    };
    rerender(element());
    await press(`group-member-accept-${ADAM}`);
    expect(acceptFriendRequest).toHaveBeenCalledWith(ADAM);
  });
});

describe('the menu on somebody', () => {
  it('offers a member only to block and report', async () => {
    openAs(ME);
    await press(`group-member-menu-${ADAM}`);
    expect(getMenu()).toEqual(['Block', 'Report']);

    await choose('Report');
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.PROFILE_REPORT_USER.getRoute(ADAM),
    );
  });

  it('blocks after a question', async () => {
    openAs(ME);
    await press(`group-member-menu-${ADAM}`);
    await choose('Block');
    expect(blockUser).not.toHaveBeenCalled();
    await press('confirm-no');
    expect(blockUser).not.toHaveBeenCalled();

    await press(`group-member-menu-${ADAM}`);
    await choose('Block');
    await press('confirm-yes');
    expect(blockUser).toHaveBeenCalledWith(ADAM);
  });

  it('says that blocking also removes them, to somebody who may do that', async () => {
    const alsoRemoves = /This also removes them from the crew\.$/;
    openAs(ME);
    await press(`group-member-menu-${ADAM}`);
    await choose('Block');
    expect(screen.getByTestId('confirm-prompt')).not.toHaveTextContent(
      alsoRemoves,
    );
    screen.unmount();

    openAs(KUBA);
    await press(`group-member-menu-${ADAM}`);
    await choose('Block');
    expect(screen.getByTestId('confirm-prompt')).toHaveTextContent(alsoRemoves);
  });

  it('lets an admin remove a member, and nobody else', async () => {
    openAs(ME, buildGroupWithAdmins());
    await press(`group-member-menu-${TERKA}`);
    expect(getMenu()).toEqual(['Block', 'Report']);
    await press(`group-member-menu-${KUBA}`);
    expect(getMenu()).toEqual(['Block', 'Report']);
    await press(`group-member-menu-${ADAM}`);
    expect(getMenu()).toEqual(['Block', 'Report', 'Remove from the crew']);

    await choose('Remove from the crew');
    expect(screen.getByTestId('confirm-title')).toHaveTextContent(
      'Remove Adam?',
    );
    expect(mockedRemove).not.toHaveBeenCalled();
    await press('confirm-yes');
    expect(mockedRemove).toHaveBeenCalledWith(GROUP_ID, ADAM);
  });

  it('lets the owner make an admin after a question, and undo it at once', async () => {
    openAs(KUBA, buildGroupWithAdmins());
    await press(`group-member-menu-${ADAM}`);
    expect(getMenu()).toEqual([
      'Make admin',
      'Block',
      'Report',
      'Remove from the crew',
    ]);
    await choose('Make admin');
    expect(mockedSetAdmin).not.toHaveBeenCalled();
    await press('confirm-yes');
    expect(mockedSetAdmin).toHaveBeenCalledWith(GROUP_ID, ADAM, true);

    await press(`group-member-menu-${TERKA}`);
    await choose('Remove as admin');
    expect(mockedSetAdmin).toHaveBeenLastCalledWith(GROUP_ID, TERKA, false);
  });

  it('closes a question about somebody who has left meanwhile', async () => {
    const {rerender} = openAs(KUBA);
    await press(`group-member-menu-${ADAM}`);
    await choose('Remove from the crew');
    const {[ADAM]: left, ...members} = buildGroup().members;
    expect(left).toBeTruthy();
    mockState = buildGroupState(buildGroup({members}), KUBA);
    rerender(element());
    expect(screen.queryByTestId('confirm')).toBeNull();
  });

  it('says under the person what went wrong', async () => {
    mockedRemove.mockRejectedValueOnce({kind: 'unknown'});
    openAs(KUBA);
    await press(`group-member-menu-${ADAM}`);
    await choose('Remove from the crew');
    await press('confirm-yes');
    expect(screen.getByTestId(`group-member-error-${ADAM}`)).toHaveTextContent(
      "Couldn't remove them. Try again.",
    );

    mockedSetAdmin.mockRejectedValueOnce({kind: 'offline'});
    await press(`group-member-menu-${TERKA}`);
    await choose('Make admin');
    await press('confirm-yes');
    expect(screen.queryByTestId(`group-member-error-${ADAM}`)).toBeNull();
    expect(screen.getByTestId(`group-member-error-${TERKA}`)).toHaveTextContent(
      "You're offline. Connect and try again.",
    );
  });
});

describe('the pending invites', () => {
  const invites = {
    [EVA]: {invited_by: ME, invited_at: 1},
    jan: {invited_by: KUBA, invited_at: 2},
  };

  it('say who invited whom, and can be taken back by the one who did', async () => {
    openAs(ME, buildGroup({invites}));
    expect(screen.getByText('Invited · 2')).toBeTruthy();
    expect(screen.getByTestId(`group-invited-${EVA}`)).toHaveTextContent(
      /Invited by you/,
    );
    expect(screen.getByTestId('group-invited-jan')).toHaveTextContent(
      /Invited by Kuba/,
    );
    expect(screen.queryByTestId('group-invited-take-back-jan')).toBeNull();

    mockedWithdraw.mockRejectedValueOnce({kind: 'unknown'});
    await press(`group-invited-take-back-${EVA}`);
    expect(mockedWithdraw).toHaveBeenCalledWith(GROUP_ID, EVA);
    expect(screen.getByTestId(`group-invited-error-${EVA}`)).toHaveTextContent(
      "Couldn't take the invite back. Try again.",
    );
  });

  it('are taken back one at a time when a double tap lands on the next', async () => {
    const now = jest.spyOn(performance, 'now').mockReturnValue(1000);
    openAs(KUBA, buildGroup({invites}));

    now.mockReturnValue(5000);
    mockState = buildGroupState(
      buildGroup({invites: {jan: invites.jan}}),
      KUBA,
    );
    screen.rerender(element());
    now.mockReturnValue(5200);
    await press('group-invited-take-back-jan');
    expect(mockedWithdraw).not.toHaveBeenCalled();

    now.mockReturnValue(5500);
    await press('group-invited-take-back-jan');
    expect(mockedWithdraw.mock.calls).toEqual([[GROUP_ID, 'jan']]);
    now.mockRestore();
  });

  it('can all be taken back by an admin, with a connection', () => {
    openAs(KUBA, buildGroup({invites}));
    expect(screen.getByTestId(`group-invited-take-back-${EVA}`)).toBeEnabled();
    screen.unmount();

    mockIsOffline = true;
    openAs(KUBA, buildGroup({invites}));
    expect(screen.getByTestId(`group-invited-take-back-${EVA}`)).toBeDisabled();
  });
});

describe('without a list to show', () => {
  it('waits, and says when the group is gone', () => {
    mockState = buildGroupState(undefined, ME);
    const {rerender} = render(element());
    expect(screen.getByTestId('group-loading')).toBeTruthy();

    mockState = buildGroupState(undefined, ME, {status: 'gone'});
    rerender(element());
    expect(screen.getByTestId('group-gone')).toBeTruthy();
  });

  it('is not there with groups off', () => {
    mockAreGroupsEnabled = false;
    openAs(ME);
    expect(screen.getByTestId('not-found')).toBeTruthy();
  });
});
