/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The switch for invites to groups, in the notification settings. */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentType, ReactNode} from 'react';
import NotificationsScreen from '@screens/Settings/NotificationsScreen';
import {setGroupInviteNotificationsEnabled} from '@userActions/PushNotification';

let mockAreGroupsEnabled = false;
let mockAreSessionsEnabled = false;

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
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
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

beforeEach(() => {
  jest.clearAllMocks();
  mockAreGroupsEnabled = false;
  mockAreSessionsEnabled = false;
  mockSwitches = {};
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
