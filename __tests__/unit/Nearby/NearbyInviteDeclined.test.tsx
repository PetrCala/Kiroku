/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test mocks the API that the real actions under the screen call */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import AcceptSessionInviteScreen from '@screens/SharedSession/AcceptSessionInviteScreen';

/**
 * Declining a session invite on its own screen, down to the matches in memory:
 * it's the user's answer to that friend, so their match is finished too.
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
jest.mock('@userActions/SharedSessionJoin', () => ({}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => undefined,
}));
const mockUserData = {
  session_invites: {
    theirs: {session_id: 'theirs', invited_by: 'kuba', invited_at: 1},
  },
};
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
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
  default: {goBack: jest.fn()},
}));

type Mocks = {default: Record<string, () => unknown>};
// Declared as a function: the mocks run before any `const` here is set.
function mockUi(name: string) {
  return jest.requireActual<Mocks>('../../utils/nearbyMocks').default[name]();
}
jest.mock('@hooks/useLocalize', () => mockUi('localize'));
jest.mock('@hooks/useThemeStyles', () => mockUi('styles'));
jest.mock('@components/Text', () => mockUi('text'));
jest.mock('@components/FlexibleLoadingIndicator', () => mockUi('nothing'));
jest.mock('@components/SharedSession/JoinSessionLayout', () => mockUi('frame'));
jest.mock('@components/SharedSession/JoinSessionHeader', () => mockUi('frame'));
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
