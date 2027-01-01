/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) and fixture keys are dictated from outside */

/**
 * The invite screen names the session's host where joining makes the user
 * friends with them, and loads their profile when the device doesn't hold it.
 * The panel, the buttons, the join flow and the profile loading are real.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import AcceptSessionInviteScreen from '@screens/SharedSession/AcceptSessionInviteScreen';
import {fetchUserProfiles} from '@userActions/Profile';
import {joinAndOpenSharedSession} from '@userActions/SharedSessionJoin';

const SESSION_ID = '-P9OgiC3vYhWKukjijY7';

let mockUserDataList: Record<string, unknown> = {};
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => mockUserDataList,
}));
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [undefined, {status: 'loaded'}],
  default: {connect: jest.fn(), connectWithoutView: jest.fn()},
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
  default: () =>
    new Proxy(
      {},
      {
        get: (_target, key) =>
          typeof key === 'string' && key.startsWith('Symbol') ? undefined : {},
      },
    ),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => undefined,
}));
let mockHostID: string | undefined;
let mockFriends: Record<string, boolean> = {};
// Onyx hands out the same invite until it changes, so the mock does too.
let mockInvite: Record<string, unknown> | undefined;
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => {
    if (!mockInvite || mockInvite.host_uid !== mockHostID) {
      mockInvite = {
        session_id: '-P9OgiC3vYhWKukjijY7',
        invited_by: 'jana',
        invited_at: 1,
        host_uid: mockHostID,
      };
    }
    return {
      friends: mockFriends,
      session_invites: {'-P9OgiC3vYhWKukjijY7': mockInvite},
    };
  },
}));
jest.mock('@hooks/useOpenSessionWhenMember', () => ({
  __esModule: true,
  default: () => false,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@userActions/Profile', () => ({
  __esModule: true,
  fetchUserProfiles: jest.fn(),
}));
jest.mock('@userActions/SharedSession', () => ({
  __esModule: true,
  getCurrentSharedSessionId: () => undefined,
}));
jest.mock('@userActions/SessionJoin', () => ({
  __esModule: true,
  navigateToJoinedSession: jest.fn(),
  openJoinedSession: jest.fn(),
}));
jest.mock('@userActions/SharedSessionJoin', () => ({
  __esModule: true,
  joinAndOpenSharedSession: jest.fn(),
  getJoinErrorKind: () => 'needs_friendship',
}));

type StandInProps = {
  children?: React.ReactNode;
  testID?: string;
  disabled?: boolean;
  onPress?: () => void;
};
type NativeStandIns = {
  View: React.ComponentType<StandInProps>;
  Text: React.ComponentType<StandInProps>;
};
jest.mock('@components/SharedSession/OwnSessionChoice', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionJoin/JoinSessionLayout', () => {
  const {View} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      footer,
    }: {
      children: React.ReactNode;
      footer?: React.ReactNode;
    }) => (
      <View>
        {children}
        {footer}
      </View>
    ),
  };
});
// A loading button can't be pressed, as in the app.
jest.mock('@components/Button', () => {
  const {Text} = jest.requireActual<NativeStandIns>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      testID,
      isLoading,
      isDisabled,
    }: {
      text: string;
      onPress: () => void;
      testID?: string;
      isLoading?: boolean;
      isDisabled?: boolean;
    }) => (
      <Text
        testID={testID}
        disabled={[isLoading, isDisabled].includes(true)}
        // A handler that does nothing: without one, the press would go on to
        // the stand-in's own `onPress`.
        onPress={[isLoading, isDisabled].includes(true) ? () => {} : onPress}>
        {isLoading ? 'loading' : text}
      </Text>
    ),
  };
});
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<NativeStandIns>('react-native').Text,
}));
jest.mock('@components/TextLink', () => ({
  __esModule: true,
  default: () => null,
}));
let mockLines: string[] = [];
jest.mock('@components/SessionJoin/JoinSessionHeader', () => ({
  __esModule: true,
  default: ({lines}: {lines: string[]}) => {
    mockLines = lines;
    return null;
  },
}));
jest.mock('@components/FlexibleLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => ({
  __esModule: true,
  default: () => null,
}));

const mockFetch = jest.mocked(fetchUserProfiles);
const mockJoin = jest.mocked(joinAndOpenSharedSession);

type Props = React.ComponentProps<typeof AcceptSessionInviteScreen>;
const inviteScreen = () => (
  <AcceptSessionInviteScreen
    route={{params: {sessionId: SESSION_ID}} as Props['route']}
    navigation={{} as Props['navigation']}
  />
);

const profile = (name: string) => ({
  profile: {display_name: name, photo_url: ''},
});

/** A request that waits until the test answers it, with a name or without. */
function holdFetch() {
  let answer: (userID?: string, name?: string) => Promise<void> = () =>
    Promise.resolve();
  mockFetch.mockReturnValueOnce(
    new Promise(resolve => {
      answer = (userID, name) =>
        act(async () => {
          if (userID && name) {
            mockUserDataList = {
              ...mockUserDataList,
              [userID]: profile(name),
            };
          }
          resolve({});
        });
    }),
  );
  return (userID?: string, name?: string) => answer(userID, name);
}

const join = () => screen.getByTestId('shared-session-join-button');
const friendship = () => screen.queryByTestId('shared-session-join-friendship');
const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
    await Promise.resolve();
  });
const hostedBy = (name: string) =>
  `sharedSessionJoin.hostedBy:{"displayName":"${name}"}`;

beforeEach(() => {
  jest.clearAllMocks();
  mockUserDataList = {jana: profile('Jana')};
  mockHostID = 'kuba';
  mockInvite = undefined;
  mockFriends = {jana: true};
  mockLines = [];
  mockFetch.mockResolvedValue({});
  mockJoin.mockReturnValue(new Promise(() => {}));
});

it('loads a host who is no friend, and waits for the name to join', async () => {
  const answer = holdFetch();
  render(inviteScreen());
  expect(mockFetch.mock.calls).toEqual([[['kuba']]]);
  expect(join()).toHaveTextContent('loading');
  expect(friendship()).toBeNull();
  await press('shared-session-join-button');
  expect(mockJoin).not.toHaveBeenCalled();
  // Declining doesn't wait.
  expect(screen.getByTestId('shared-session-invite-decline')).toBeEnabled();

  await answer('kuba', 'Kuba');
  expect(friendship()).toHaveTextContent(
    'sharedSessionJoin.becomeFriends:{"displayName":"Kuba"}',
  );
  expect(join()).toHaveTextContent(
    'sharedSessionJoin.joinAndAdd:{"displayName":"Kuba"}',
  );
  expect(mockLines).toContain(hostedBy('Kuba'));
  await press('shared-session-join-button');
  expect(mockJoin.mock.lastCall?.[1]?.confirmFriendship).toBe(true);
});

it.each([
  ['fails', () => mockFetch.mockRejectedValueOnce(new Error('No'))],
  ['finds nobody', () => mockFetch.mockResolvedValueOnce({})],
])('uses generic words when the request %s', async (_name, prepareRequest) => {
  prepareRequest();
  render(inviteScreen());
  await act(async () => {});
  expect(friendship()).toHaveTextContent(
    'sharedSessionJoin.becomeFriendsWithHost',
  );
  expect(join()).toHaveTextContent('sharedSessionJoin.joinAndAddHost');
  expect(join()).toBeEnabled();
});

it('asks a friend of the host for no confirmation, and does not wait', () => {
  mockFriends = {jana: true, kuba: true};
  holdFetch();
  render(inviteScreen());
  expect(friendship()).toBeNull();
  expect(join()).toHaveTextContent('sharedSessionJoin.join');
  expect(join()).toBeEnabled();
});

it('loads and names the new host when the session is handed over', async () => {
  mockUserDataList = {jana: profile('Jana'), kuba: profile('Kuba')};
  render(inviteScreen());
  expect(mockFetch).not.toHaveBeenCalled();
  expect(mockLines).toContain(hostedBy('Kuba'));

  const answer = holdFetch();
  mockHostID = 'ota';
  screen.rerender(inviteScreen());
  expect(mockFetch.mock.calls).toEqual([[['ota']]]);
  expect(join()).toHaveTextContent('loading');
  expect(friendship()).toBeNull();
  expect(mockLines).not.toContain(hostedBy('Kuba'));

  await answer('ota', 'Ota');
  expect(join()).toHaveTextContent(
    'sharedSessionJoin.joinAndAdd:{"displayName":"Ota"}',
  );
  expect(mockLines).toContain(hostedBy('Ota'));
});

it('joins without a host, and confirms in generic words on a 428', async () => {
  mockHostID = undefined;
  mockJoin.mockRejectedValueOnce(new Error('428'));
  render(inviteScreen());
  expect(mockFetch).not.toHaveBeenCalled();
  expect(friendship()).toBeNull();

  await press('shared-session-join-button');
  expect(mockJoin.mock.lastCall?.[1]?.confirmFriendship).toBeUndefined();
  expect(friendship()).toHaveTextContent(
    'sharedSessionJoin.becomeFriendsWithHost',
  );
  expect(join()).toHaveTextContent('sharedSessionJoin.joinAndAddHost');
});
