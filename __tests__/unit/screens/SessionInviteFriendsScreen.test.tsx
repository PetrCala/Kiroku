/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Inviting friends while in another live shared session (Sessions v2 W6b,
 * contract 1.3). The first invite shares a session that is still solo, which
 * takes the user out of the other one: the picker says so over its button, and
 * the send names it.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import SessionInviteFriendsScreen from '@screens/SharedSession/SessionInviteFriendsScreen';
import {shareWithFriends} from '@userActions/SharedSessionJoin';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';

const SESSION_ID = '-Nsolo';
const SAM = 'sam';

let mockOnyx: Record<string, unknown> = {};
let mockStored: Record<string, Partial<DrinkingSession>> | undefined;
let mockCurrent: {sessionId: string; notice: string | undefined} | undefined;

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key]],
  };
});
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({friends: {sam: true}}),
}));
jest.mock('@hooks/useFriendsData', () => ({
  __esModule: true,
  default: () => ({
    profileList: {sam: {display_name: 'Sam', photo_url: ''}},
    userStatusList: {},
    isLoading: false,
  }),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useSharedSessionToLeave', () => ({
  __esModule: true,
  default: ({
    namedSessionId,
    isNeeded,
  }: {
    namedSessionId?: string;
    isNeeded?: boolean;
  }) => {
    if (!isNeeded) {
      return undefined;
    }
    return namedSessionId
      ? {sessionId: namedSessionId, notice: `leave ${namedSessionId}`}
      : mockCurrent;
  },
}));
jest.mock('@userActions/SharedSession', () => ({
  openSharedSession: jest.fn(),
  getCurrentSharedSessionId: (error: {currentSessionId?: string}) =>
    error.currentSessionId,
}));
jest.mock('@userActions/SharedSessionJoin', () => ({
  shareWithFriends: jest.fn(),
  getJoinErrorKind: (error: {kind?: string}) => error.kind ?? 'unknown',
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));

type ChildrenProps = {children?: React.ReactNode};
// Declared as functions: the mocks run before any `const` here is set.
function mockPassThrough() {
  return {
    __esModule: true,
    default: ({children}: ChildrenProps) => children,
  };
}
function mockNothing() {
  return {__esModule: true, default: () => null};
}
jest.mock('@components/ScreenWrapper', () => mockPassThrough());
jest.mock('@components/FixedFooter', () => mockPassThrough());
jest.mock('@components/HeaderWithBackButton', () => mockNothing());
jest.mock('@components/Icon', () => mockNothing());
jest.mock('@components/ProfileImage', () => mockNothing());
jest.mock('@components/SelectCircle', () => mockNothing());
jest.mock('@components/Social/NoFriendInfo', () => mockNothing());
jest.mock('@components/Social/SearchWindow', () => mockNothing());
jest.mock('@components/Social/UserOverviewSkeleton', () => mockNothing());
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockNothing());
jest.mock('@components/Icon/KirokuIcons', () => ({}));
type PressProps = ChildrenProps & {
  onPress?: () => void;
  testID?: string;
  text?: string;
  disabled?: boolean;
  isDisabled?: boolean;
};
function mockPressable({
  onPress,
  testID,
  text,
  children,
  disabled,
  isDisabled,
}: PressProps) {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return (
    <Text
      testID={testID}
      onPress={disabled || isDisabled ? undefined : onPress}>
      {text ?? children}
    </Text>
  );
}
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: (props: PressProps) => mockPressable(props),
}));
jest.mock('@components/Pressable', () => ({
  PressableWithFeedback: (props: PressProps) => mockPressable(props),
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: (props: PressProps) => mockPressable(props),
}));

const mockShare = jest.mocked(shareWithFriends);
const LEAVE = 'session-invite-friends-leave';

function renderScreen() {
  const Screen = SessionInviteFriendsScreen as unknown as React.ComponentType<{
    route: {params: {sessionId: string}};
    navigation: unknown;
  }>;
  render(<Screen route={{params: {sessionId: SESSION_ID}}} navigation={{}} />);
}

const pickSam = () =>
  fireEvent.press(screen.getByTestId(`session-invite-friend-${SAM}`));

const send = () =>
  act(async () => {
    fireEvent.press(screen.getByTestId('session-invite-friends-send'));
    await Promise.resolve();
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockOnyx = {[ONYXKEYS.ONGOING_SESSION_DATA]: {id: SESSION_ID}};
  mockStored = undefined;
  mockCurrent = undefined;
  mockShare.mockResolvedValue({[SAM]: 'invited'});
});

describe('SessionInviteFriendsScreen', () => {
  it('sends as ever when there is no other session', async () => {
    renderScreen();
    expect(screen.queryByTestId(LEAVE)).toBeNull();
    pickSam();
    await send();
    expect(mockShare).toHaveBeenCalledWith(SESSION_ID, [SAM], undefined);
  });

  it('says which session the invite leaves, and names it', async () => {
    mockCurrent = {sessionId: 'other', notice: "You'll leave Kim's session."};
    renderScreen();
    expect(screen.getByTestId(LEAVE).props.children).toBe(
      "You'll leave Kim's session.",
    );
    pickSam();
    await send();
    expect(mockShare).toHaveBeenCalledWith(SESSION_ID, [SAM], 'other');
  });

  it('says nothing for a session that is shared already', () => {
    mockCurrent = {sessionId: 'other', notice: "You'll leave Kim's session."};
    mockStored = {[SESSION_ID]: {shared: true, ongoing: true}};
    renderScreen();
    expect(screen.queryByTestId(LEAVE)).toBeNull();
  });

  it('asks when only the server knew, with the same friends still picked', async () => {
    mockShare.mockRejectedValueOnce({
      kind: 'leave_current_required',
      currentSessionId: 'elsewhere',
    });
    renderScreen();
    pickSam();
    await send();
    expect(screen.getByTestId(LEAVE).props.children).toBe('leave elsewhere');
    expect(screen.queryByTestId('session-invite-friends-message')).toBeNull();

    await send();
    expect(mockShare).toHaveBeenLastCalledWith(SESSION_ID, [SAM], 'elsewhere');
  });

  it('says when the drinks of the other one are still on their way', async () => {
    mockCurrent = {sessionId: 'other', notice: "You'll leave Kim's session."};
    mockShare.mockRejectedValueOnce({kind: 'still_saving'});
    renderScreen();
    pickSam();
    await send();
    expect(
      screen.getByTestId('session-invite-friends-message').props.children,
    ).toBe('sharedSessionJoin.error.stillSaving');
  });
});
