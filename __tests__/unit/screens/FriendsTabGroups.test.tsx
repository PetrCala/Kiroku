/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Groups on the Friends tab (docs/groups.md, 4.1): the invites waiting for an
 * answer, the strip of groups, and the line that offers a first one. And that
 * groups which come late don't push the friends down.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentType} from 'react';
import FirstGroupEntry from '@components/Groups/FirstGroupEntry';
import FriendsTabGroups from '@components/Groups/FriendsTabGroups';
import Navigation from '@libs/Navigation/Navigation';
import {respondToGroupInvite} from '@userActions/GroupMembership';
import * as Profile from '@userActions/Profile';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {GroupList, GroupListInvite} from '@src/types/onyx';
import {buildGroupListItem, GROUP_ID, KUBA} from '../../utils/groupFixtures';
import type {GroupScreenMocks as Mocks} from '../../utils/groupScreenMocks';
import {buildPlus} from '../../utils/plusFixtures';
import type {PlusFixtures} from '../../utils/plusFixtures';

let mockStore: Record<string, unknown> = {};
let mockStorageStatus = 'loaded';
let mockIsFocused = true;
let mockIsOffline = false;
let mockAreGroupsEnabled = true;
let mockAreSessionsEnabled = true;
let mockPlus = buildPlus({isPlanOn: false});

jest.mock('react-native-onyx', () => ({
  ...jest.requireActual<Record<string, unknown>>('react-native-onyx'),
  __esModule: true,
  useOnyx: (key: string) => [mockStore[key], {status: mockStorageStatus}],
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockIsFocused,
}));
jest.mock('@hooks/usePlus', () => ({
  __esModule: true,
  default: () => mockPlus,
}));
jest.mock(
  '@components/PlusLimitSheet',
  () =>
    jest.requireActual<PlusFixtures>('../../utils/plusFixtures').limitSheetMock,
);
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockAreGroupsEnabled,
}));
jest.mock('@hooks/useGroupSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreSessionsEnabled,
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useLocalize', () => {
  const {default: translate} = jest.requireActual<{default: unknown}>(
    '../../utils/translateEn',
  );
  return {
    __esModule: true,
    default: () => ({translate, preferredLocale: 'en'}),
  };
});
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@userActions/Group', () => ({
  getGroupErrorKind: (error: {kind: string}) => error.kind,
}));
jest.mock('@userActions/GroupMembership', () => ({
  respondToGroupInvite: jest.fn(),
}));
jest.mock('@userActions/Profile', () => ({
  fetchUserProfiles: jest.fn(() => Promise.resolve()),
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{Pressable: ComponentType}>(
    'react-native',
  );
  return {__esModule: true, PressableWithFeedback: Pressable};
});
jest.mock(
  '@components/Button',
  () => jest.requireActual<Mocks>('../../utils/groupScreenMocks').button,
);

const mockedRespond = jest.mocked(respondToGroupInvite);
const mockedNavigate = jest.mocked(Navigation.navigate);
const mockedFetch = jest.mocked(Profile.fetchUserProfiles);

function buildInvite(name: string, invitedAt: number): GroupListInvite {
  return {name, icon: 'owl', invited_by: KUBA, invited_at: invitedAt};
}

function hold(list: GroupList | undefined): void {
  mockStore = {
    [ONYXKEYS.GROUP_LIST]: list,
    [ONYXKEYS.USER_DATA_LIST]: {[KUBA]: {profile: {display_name: 'Kuba'}}},
  };
}

const ONE_GROUP = {groups: {[GROUP_ID]: buildGroupListItem()}, invites: {}};
const buildTree = (isListShown = true) => (
  <>
    <FriendsTabGroups isListShown={isListShown} />
    <FirstGroupEntry />
  </>
);

beforeEach(() => {
  jest.clearAllMocks();
  mockStorageStatus = 'loaded';
  mockIsFocused = true;
  mockIsOffline = false;
  mockAreGroupsEnabled = true;
  mockAreSessionsEnabled = true;
  mockPlus = buildPlus({isPlanOn: false});
  mockedRespond.mockResolvedValue(undefined);
  hold({groups: {}, invites: {}});
});

describe('the strip of groups', () => {
  it('has every group, those with a session on first, and a new one last', () => {
    hold({
      groups: {
        a: buildGroupListItem({name: 'Áčko'}),
        b: buildGroupListItem({name: 'Béčko', has_session: true}),
      },
    });
    render(buildTree());
    expect(screen.getByText('Crews · 2')).toBeTruthy();
    const labels = screen
      .getAllByRole('button')
      .map(button => button.props.accessibilityLabel as string);
    expect(labels).toEqual([
      'Open Béčko, a session is on',
      'Open Áčko',
      'Start a new crew',
    ]);
    expect(screen.getByTestId('group-strip-session-b')).toBeTruthy();
    expect(screen.queryByTestId('group-strip-session-a')).toBeNull();
  });

  it('opens a group, and the form for a new one', () => {
    hold(ONE_GROUP);
    render(buildTree());
    fireEvent.press(screen.getByTestId(`group-strip-${GROUP_ID}`));
    expect(mockedNavigate).toHaveBeenLastCalledWith(
      ROUTES.GROUP.getRoute(GROUP_ID),
    );
    fireEvent.press(screen.getByTestId('group-strip-new'));
    expect(mockedNavigate).toHaveBeenLastCalledWith(ROUTES.GROUP_CREATE);
  });

  it('marks no session while groups have none', () => {
    mockAreSessionsEnabled = false;
    hold({groups: {b: buildGroupListItem({has_session: true})}});
    render(buildTree());
    expect(screen.queryByTestId('group-strip-session-b')).toBeNull();
  });
});

describe('with Kiroku Plus on', () => {
  const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));

  it('says at the limit that another group takes Plus', () => {
    mockPlus = buildPlus();
    hold({groups: {a: buildGroupListItem({role: CONST.GROUP.ROLE.OWNER})}});
    render(buildTree());
    press('group-strip-new');
    expect(screen.getByTestId('limit-sheet')).toHaveTextContent('OWN_CREWS 1');
    expect(mockedNavigate).not.toHaveBeenCalled();
  });

  it("does not count somebody else's groups", () => {
    mockPlus = buildPlus();
    hold({groups: {a: buildGroupListItem({role: CONST.GROUP.ROLE.MEMBER})}});
    render(buildTree());
    press('group-strip-new');
    expect(mockedNavigate).toHaveBeenLastCalledWith(ROUTES.GROUP_CREATE);
  });

  it('says it before the first one too, when groups are all Plus', () => {
    mockPlus = buildPlus({
      override: {features: {OWN_CREWS: {treatment: 'locked'}}},
    });
    render(buildTree());
    press('groups-start-first');
    expect(screen.getByTestId('limit-sheet')).toHaveTextContent('OWN_CREWS 0');
    expect(mockedNavigate).not.toHaveBeenCalled();
  });
});

describe('invites', () => {
  const THREE = {
    a: buildInvite('Áčko', 3),
    b: buildInvite('Béčko', 2),
    c: buildInvite('Céčko', 1),
  };

  it('shows two and opens the rest', () => {
    hold({groups: {}, invites: THREE});
    render(buildTree());
    expect(screen.queryByText('Céčko')).toBeNull();
    expect(screen.getByText('and 1 more')).toBeTruthy();

    fireEvent.press(screen.getByTestId('group-invites-more'));
    expect(screen.getByText('Céčko')).toBeTruthy();

    fireEvent.press(screen.getByTestId('group-invites-more'));
    expect(screen.queryByText('Céčko')).toBeNull();
  });

  it('shows no heading for groups there are none of', () => {
    hold({groups: {}, invites: {a: THREE.a}});
    render(buildTree());
    expect(screen.getByTestId('group-invite-row-a')).toBeTruthy();
    expect(screen.queryByTestId('group-invites-more')).toBeNull();
    expect(screen.queryByTestId('groups-strip')).toBeNull();
  });

  it('opens the join screen and never joins by itself', () => {
    hold({groups: {}, invites: {a: THREE.a}});
    render(buildTree());
    fireEvent.press(screen.getByTestId('group-invite-join-a'));
    fireEvent.press(screen.getByTestId('group-invite-open-a'));
    expect(mockedNavigate.mock.calls).toEqual([
      [ROUTES.GROUP_INVITED.getRoute('a')],
      [ROUTES.GROUP_INVITED.getRoute('a')],
    ]);
    expect(mockedRespond).not.toHaveBeenCalled();
  });

  it('declines, and says so when that fails', async () => {
    mockedRespond.mockRejectedValue({kind: 'unknown'});
    hold({groups: {}, invites: {a: THREE.a}});
    render(buildTree());
    await act(async () => {
      fireEvent.press(screen.getByTestId('group-invite-decline-a'));
    });
    expect(mockedRespond).toHaveBeenCalledWith('a', false);
    expect(screen.getByTestId('group-invite-error-a')).toHaveTextContent(
      "Couldn't decline the invite. Try again.",
    );
  });

  it('answers one invite when a double tap lands on the next', () => {
    const now = jest.spyOn(performance, 'now').mockReturnValue(1000);
    hold({groups: {}, invites: THREE});
    render(buildTree());

    // The first one is answered, and the next moves up under the finger.
    now.mockReturnValue(5000);
    hold({groups: {}, invites: {b: THREE.b, c: THREE.c}});
    screen.rerender(buildTree());
    now.mockReturnValue(5200);
    fireEvent.press(screen.getByTestId('group-invite-decline-b'));
    fireEvent.press(screen.getByTestId('group-invite-join-b'));
    expect(mockedRespond).not.toHaveBeenCalled();
    expect(mockedNavigate).not.toHaveBeenCalled();

    now.mockReturnValue(5500);
    fireEvent.press(screen.getByTestId('group-invite-decline-b'));
    expect(mockedRespond.mock.calls).toEqual([['b', false]]);
    now.mockRestore();
  });

  it('declines nothing without a connection', () => {
    mockIsOffline = true;
    hold({groups: {}, invites: {a: THREE.a}});
    render(buildTree());
    fireEvent.press(screen.getByTestId('group-invite-decline-a'));
    expect(mockedRespond).not.toHaveBeenCalled();
  });

  it('asks once for whoever invited, and names nobody until then', () => {
    hold({groups: {}, invites: THREE});
    mockStore[ONYXKEYS.USER_DATA_LIST] = {};
    render(buildTree());
    expect(screen.getAllByText('Someone invited you')).toHaveLength(2);
    screen.rerender(buildTree());
    expect(mockedFetch.mock.calls).toEqual([[[KUBA]]]);
  });
});

describe('the line that offers a first group', () => {
  it('shows with no group', () => {
    render(buildTree());
    expect(screen.queryByTestId('groups-strip')).toBeNull();
    fireEvent.press(screen.getByTestId('groups-start-first'));
    expect(mockedNavigate).toHaveBeenCalledWith(ROUTES.GROUP_CREATE);
  });

  it('shows next to an invite that waits for an answer', () => {
    hold({groups: {}, invites: {a: buildInvite('Áčko', 1)}});
    render(buildTree());
    expect(screen.getByTestId('group-invite-row-a')).toBeTruthy();
    fireEvent.press(screen.getByTestId('groups-start-first'));
    expect(mockedNavigate).toHaveBeenCalledWith(ROUTES.GROUP_CREATE);
  });

  it('waits until it is known that there are none', () => {
    hold(undefined);
    render(buildTree());
    expect(screen.queryByTestId('groups-start-first')).toBeNull();
  });

  it('is gone with a group', () => {
    hold(ONE_GROUP);
    render(buildTree());
    expect(screen.queryByTestId('groups-start-first')).toBeNull();
  });
});

describe('groups that come late', () => {
  it('leave the friends where they are until the next visit', () => {
    hold(undefined);
    render(buildTree());
    hold(ONE_GROUP);
    screen.rerender(buildTree());
    expect(screen.queryByTestId('groups-strip')).toBeNull();

    mockIsFocused = false;
    screen.rerender(buildTree());
    expect(screen.queryByTestId('groups-strip')).toBeNull();
    mockIsFocused = true;
    screen.rerender(buildTree());
    expect(screen.getByTestId('groups-strip')).toBeTruthy();
  });

  it('show at once when there are no friends to push down', () => {
    hold(undefined);
    render(buildTree(false));
    hold(ONE_GROUP);
    screen.rerender(buildTree(false));
    expect(screen.getByTestId('groups-strip')).toBeTruthy();
  });

  it('show when only the device was still being read', () => {
    hold(undefined);
    mockStorageStatus = 'loading';
    render(buildTree());
    mockStorageStatus = 'loaded';
    hold(ONE_GROUP);
    screen.rerender(buildTree());
    expect(screen.getByTestId('groups-strip')).toBeTruthy();
  });

  it('do not take away what is there when they are read again', () => {
    hold(ONE_GROUP);
    render(buildTree());
    hold({
      groups: {...ONE_GROUP.groups, x: buildGroupListItem({name: 'Nová'})},
    });
    screen.rerender(buildTree());
    expect(screen.getByText('Crews · 2')).toBeTruthy();
  });
});

it('shows nothing with groups off', () => {
  mockAreGroupsEnabled = false;
  hold({...ONE_GROUP, invites: {a: buildInvite('Áčko', 1)}});
  render(buildTree());
  expect(screen.toJSON()).toBeNull();
});
