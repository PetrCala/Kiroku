/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** With groups off no screen of theirs opens, whatever link leads to it. */
import type {StackScreenProps} from '@react-navigation/stack';
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentType, ReactNode} from 'react';
import type {PublicScreensParamList} from '@libs/Navigation/types';
import CreateGroupScreen from '@screens/Groups/CreateGroupScreen';
import EditGroupScreen from '@screens/Groups/EditGroupScreen';
import GroupHandOverScreen from '@screens/Groups/GroupHandOverScreen';
import GroupInviteFriendsScreen from '@screens/Groups/GroupInviteFriendsScreen';
import GroupInviteScreen from '@screens/Groups/GroupInviteScreen';
import GroupMembersScreen from '@screens/Groups/GroupMembersScreen';
import GroupMonthScreen from '@screens/Groups/GroupMonthScreen';
import GroupScreen from '@screens/Groups/GroupScreen';
import GroupSettingsScreen from '@screens/Groups/GroupSettingsScreen';
import GroupStartSessionScreen from '@screens/Groups/GroupStartSessionScreen';
import JoinGroupScreen from '@screens/Groups/JoinGroupScreen';
import ReportGroupScreen from '@screens/Groups/ReportGroupScreen';
import NotificationsScreen from '@screens/Settings/NotificationsScreen';
import {stashPendingInvite} from '@userActions/FriendInvite';
import {setGroupInviteNotificationsEnabled} from '@userActions/PushNotification';
import SCREENS from '@src/SCREENS';

let mockAreGroupsEnabled = false;
let mockAreSessionsEnabled = false;
let mockUserID: string | undefined = 'me';

type LayoutProps = {testID?: string; children?: ReactNode};
type NativeStandIns = Record<'View' | 'Text', ComponentType<LayoutProps>>;
type SwitchProps = {
  accessibilityLabel: string;
  isOn: boolean;
  onToggle: (isOn: boolean) => void;
};
let mockSwitches: Record<string, SwitchProps> = {};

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
  default: () => false,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/usePushPermissionStatus', () => ({
  __esModule: true,
  default: () => ({status: 'granted', refresh: jest.fn()}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({
    auth: {currentUser: mockUserID ? {uid: mockUserID} : null},
  }),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@userActions/FriendInvite', () => ({
  __esModule: true,
  stashPendingInvite: jest.fn(),
  clearPendingInvite: jest.fn(),
}));
jest.mock('@userActions/PushNotification', () => ({
  __esModule: true,
  setGroupInviteNotificationsEnabled: jest.fn(),
}));
jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: () => [undefined, {status: 'loaded'}],
  };
});

/**
 * The frame around a screen, reduced to its test id and what's inside. Declared
 * as a function: the mocks run before any `const` here is set.
 */
function mockLayout() {
  const {View} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({testID, children}: LayoutProps) => (
      <View testID={testID}>{children}</View>
    ),
  };
}
jest.mock('@components/ScreenWrapper', () => mockLayout());
jest.mock('@components/ScrollView', () => mockLayout());
jest.mock('@components/Section', () => mockLayout());
jest.mock('@components/SharedSession/JoinSessionLayout', () => mockLayout());
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({children}: LayoutProps) => <Text>{children}</Text>,
  };
});
jest.mock('@components/Switch', () => ({
  __esModule: true,
  default: (props: SwitchProps) => {
    mockSwitches[props.accessibilityLabel] = props;
    return null;
  },
}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {View} = jest.requireActual<NativeStandIns>('react-native');
  return {__esModule: true, default: () => <View testID="not-found" />};
});

const SCREENS_OF_GROUPS: Array<[name: string, screen: ComponentType]> = [
  ['CreateGroupScreen', CreateGroupScreen],
  ['GroupScreen', GroupScreen],
  ['GroupMonthScreen', GroupMonthScreen],
  ['GroupMembersScreen', GroupMembersScreen],
  ['GroupInviteScreen', GroupInviteScreen],
  ['GroupInviteFriendsScreen', GroupInviteFriendsScreen],
  ['GroupSettingsScreen', GroupSettingsScreen],
  ['EditGroupScreen', EditGroupScreen],
  ['GroupHandOverScreen', GroupHandOverScreen],
  ['ReportGroupScreen', ReportGroupScreen],
];

beforeEach(() => {
  jest.clearAllMocks();
  mockAreGroupsEnabled = false;
  mockAreSessionsEnabled = false;
  mockUserID = 'me';
  mockSwitches = {};
});

describe('the screens of groups', () => {
  it.each(SCREENS_OF_GROUPS)('%s opens only with groups on', (name, Screen) => {
    const {unmount} = render(<Screen />);
    expect(screen.getByTestId('not-found')).toBeTruthy();
    unmount();
    mockAreGroupsEnabled = true;
    render(<Screen />);
    expect(screen.queryByTestId('not-found')).toBeNull();
    expect(screen.getByTestId(name)).toBeTruthy();
  });

  it('starting a session with one needs shared sessions too', () => {
    mockAreGroupsEnabled = true;
    const {unmount} = render(<GroupStartSessionScreen />);
    expect(screen.getByTestId('not-found')).toBeTruthy();
    unmount();
    mockAreSessionsEnabled = true;
    render(<GroupStartSessionScreen />);
    expect(screen.getByTestId('GroupStartSessionScreen')).toBeTruthy();
  });
});

describe('the link of a group', () => {
  type Props = StackScreenProps<
    PublicScreensParamList,
    typeof SCREENS.GROUP_JOIN
  >;
  const route = {
    key: 'k',
    name: SCREENS.GROUP_JOIN,
    params: {code: 'K7QX2MABCD'},
  } as Props['route'];
  const navigation = {} as Props['navigation'];
  const open = () =>
    render(<JoinGroupScreen route={route} navigation={navigation} />);

  it('says that joining is not available yet, and keeps nothing', () => {
    mockUserID = undefined;
    open();
    expect(screen.getByTestId('group-join-unavailable')).toBeTruthy();
    expect(stashPendingInvite).not.toHaveBeenCalled();
  });

  it('is kept through sign-up with groups on', () => {
    mockAreGroupsEnabled = true;
    mockUserID = undefined;
    open();
    expect(screen.queryByTestId('group-join-unavailable')).toBeNull();
    expect(stashPendingInvite).toHaveBeenCalledWith('k7qx2mabcd', 'group');
  });
});

describe('the switch for invites to groups', () => {
  const LABEL = 'notificationsScreen.groupInvites.label';

  it('is there only with groups on, and saves the choice', async () => {
    const {unmount} = render(<NotificationsScreen />);
    await act(async () => {});
    expect(screen.queryByTestId('notifications-group-invites')).toBeNull();
    unmount();

    mockAreGroupsEnabled = true;
    render(<NotificationsScreen />);
    expect(screen.getByTestId('notifications-group-invites')).toBeTruthy();
    expect(mockSwitches[LABEL]?.isOn).toBe(true);
    mockSwitches[LABEL]?.onToggle(false);
    expect(setGroupInviteNotificationsEnabled).toHaveBeenCalledWith(false);
  });
});
