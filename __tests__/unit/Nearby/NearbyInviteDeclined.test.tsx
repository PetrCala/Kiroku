/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test mocks the API that the real actions under the screen call */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import NearbyBanner from '@components/Nearby/NearbyBanner';
import NearbyCard from '@components/Nearby/NearbyCard';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import AcceptSessionInviteScreen from '@screens/SharedSession/AcceptSessionInviteScreen';

/**
 * Declining a session invite on its own screen, down to the matches in memory:
 * it's the user's answer to that friend, so their match is finished too. A match
 * from after the no is another matter, up to the card and the banner.
 */
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {connect: jest.fn(), connectWithoutView: jest.fn()},
  useOnyx: () => [undefined, {status: 'loaded'}],
}));
jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
  read: jest.fn(),
  write: jest.fn(),
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'petr'}}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'petr'}}}),
}));
jest.mock('@libs/Network/SequentialQueue', () => ({}));
jest.mock('@userActions/Device', () => ({
  getDeviceID: () => Promise.resolve('phone'),
}));
jest.mock('@userActions/DrinkingSession', () => ({}));
jest.mock('@userActions/PersistedRequests', () => ({}));
jest.mock('@userActions/SessionJoin', () => ({}));
jest.mock('@userActions/SharedSessionJoin', () => ({}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => undefined,
}));
const INVITED = {
  friends: {kuba: true},
  session_invites: {
    theirs: {session_id: 'theirs', invited_by: 'kuba', invited_at: 1},
  },
};
let mockUserData: Record<string, unknown> = INVITED;
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
jest.mock('@hooks/useNearbyFriends', () => ({
  __esModule: true,
  default: () => ({isOn: true, liveSessionID: 'mine', friendIDs: ['kuba']}),
}));
jest.mock('@hooks/useMissingProfiles', () => ({
  __esModule: true,
  default: () => ({pendingIDs: new Set()}),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useOpenSessionWhenMember', () => ({
  __esModule: true,
  default: () => false,
}));
jest.mock('@hooks/useSharedSessionJoin', () => ({
  __esModule: true,
  default: () => ({isJoining: false}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), getActiveRoute: () => '/statistics'},
}));

type Mocks = {default: Record<string, () => unknown>};
// Declared as a function: the mocks run before any `const` here is set.
function mockUi(name: string) {
  return jest.requireActual<Mocks>('../../utils/nearbyMocks').default[name]();
}
jest.mock('@hooks/useLocalize', () => mockUi('localize'));
jest.mock('@hooks/useThemeStyles', () => mockUi('styles'));
jest.mock('@hooks/useTheme', () => mockUi('theme'));
jest.mock('@components/OnyxProvider', () => ({
  useUserData: () => undefined,
}));
jest.mock('@components/Icon', () => mockUi('nothing'));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/ProfileImage', () => mockUi('nothing'));
jest.mock('@components/Button', () => mockUi('button'));
jest.mock('@components/Pressable', () => mockUi('pressable'));
jest.mock('@components/PushNotifications/ForegroundBanner', () =>
  mockUi('banner'),
);
jest.mock('@components/Text', () => mockUi('text'));
jest.mock('@components/FlexibleLoadingIndicator', () => mockUi('nothing'));
jest.mock('@components/SessionJoin/JoinSessionLayout', () => mockUi('frame'));
jest.mock('@components/SessionJoin/JoinSessionHeader', () => mockUi('frame'));
jest.mock('@components/SharedSession/JoinSessionPanel', () =>
  mockUi('nothing'),
);
jest.mock('@components/SharedSession/JoinSessionActions', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({onSecondaryPress}: {onSecondaryPress: () => void}) => (
      <Text testID="decline" onPress={onSecondaryPress} />
    ),
  };
});
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockUi('nothing'));

const {DISMISS_NEARBY_MATCH, RESPOND_SHARED_SESSION_INVITE} =
  SIDE_EFFECT_REQUEST_COMMANDS;
const mockRequest = jest.mocked(API.makeRequestWithSideEffects);
const Screen = AcceptSessionInviteScreen as unknown as React.ComponentType<{
  route: {params: {sessionId: string}};
}>;

async function decline(): Promise<void> {
  render(<Screen route={{params: {sessionId: 'theirs'}}} />);
  await act(async () => {
    fireEvent.press(screen.getByTestId('decline'));
    for (let i = 0; i < 20; i++) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.resolve();
    }
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRequest.mockResolvedValue({jsonCode: 200});
  mockUserData = INVITED;
  MatchesStore.clearMatches();
  MatchesStore.setMatches({
    kuba: {at: 1, expires_at: Date.now() + 60 * 60 * 1000, action: 'invite'},
  });
});

it('finishes the match with the friend who invited', async () => {
  await decline();
  expect(mockRequest.mock.calls).toEqual([
    [RESPOND_SHARED_SESSION_INVITE, {sessionId: 'theirs', accept: false}],
    [DISMISS_NEARBY_MATCH, {deviceId: 'phone', friendId: 'kuba'}],
  ]);
  expect(MatchesStore.getMatches()).toEqual({});
});

it.each([
  ['also when the invite was already gone', '404', []],
  ['but not when the answer did not get through', '500', ['kuba']],
])('%s', async (_name, status, left) => {
  mockRequest.mockRejectedValueOnce(new HttpsError({message: 'no', status}));
  await decline();
  expect(Object.keys(MatchesStore.getMatches())).toEqual(left);
});

it('hides a match from before the no that comes late, but shows a new one', async () => {
  MatchesStore.clearMatches();
  await decline();
  // The answer took the invite away.
  mockUserData = {friends: {kuba: true}};
  screen.unmount();
  render(
    <>
      <NearbyCard />
      <NearbyBanner />
    </>,
  );
  const list = (at: number) =>
    act(() =>
      MatchesStore.setMatches({
        kuba: {at, expires_at: at + 60 * 60 * 1000, action: 'invite'},
      }),
    );
  list(Date.now() - 1000);
  expect(screen.queryByTestId('nearby-card')).toBeNull();
  expect(screen.queryByTestId('nearby-banner')).toBeNull();

  // Otherwise inviting the user first would be a way to look for them unnoticed.
  list(Date.now() + 1000);
  expect(screen.getByTestId('nearby-card')).toBeTruthy();
  expect(screen.getByTestId('nearby-banner')).toBeTruthy();
});
