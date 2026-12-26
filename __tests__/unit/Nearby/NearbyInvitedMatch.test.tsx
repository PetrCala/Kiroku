/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test mocks the API that the real action under the screen calls */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React, {useSyncExternalStore} from 'react';
import * as API from '@libs/API';
import {SIDE_EFFECT_REQUEST_COMMANDS} from '@libs/API/types';
import * as MatchesStore from '@libs/Nearby/matchesStore';
import NearbyMatchScreen from '@screens/Nearby/NearbyMatchScreen';
import type {NearbyMatch} from '@src/types/onyx';

/**
 * Inviting a friend from their match, down to the matches in memory: whatever
 * the server makes of putting the match away, it mustn't come back and offer to
 * invite them again.
 */
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    update: jest.fn(() => Promise.resolve()),
    merge: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: () => [undefined],
}));
jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'petr'}}),
}));
jest.mock('@libs/Network/SequentialQueue', () => ({}));
jest.mock('@userActions/Device', () => ({
  getDeviceID: () => Promise.resolve('phone'),
}));
jest.mock('@userActions/DrinkingSession', () => ({}));
jest.mock('@userActions/PersistedRequests', () => ({}));
jest.mock('@hooks/useNearbyMatches', () => {
  // The real store, without the friends and names that the real hook adds.
  const store = jest.requireActual<typeof MatchesStore>(
    '@libs/Nearby/matchesStore',
  );
  const useMatches = () =>
    Object.entries(useSyncExternalStore(store.subscribe, store.getMatches)).map(
      ([friendID, match]) => ({friendID, match, isFriend: true}),
    );
  return {__esModule: true, default: useMatches};
});
jest.mock('@hooks/useNearbyFriends', () => ({
  __esModule: true,
  default: () => ({liveSessionID: 'mine', pickedFriendIDs: ['kuba']}),
}));
jest.mock('@hooks/useNearbyFriendsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useMissingProfiles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useSharedSessionToLeave', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@userActions/SharedSession', () => ({}));
jest.mock('@userActions/SharedSessionJoin', () => ({
  shareWithFriends: () => Promise.resolve({kuba: 'invited'}),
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
jest.mock('@components/Button', () => mockUi('button'));
jest.mock('@components/Text', () => mockUi('text'));
jest.mock('@components/SharedSession/JoinSessionLayout', () => mockUi('frame'));
jest.mock('@components/SharedSession/JoinSessionHeader', () => mockUi('frame'));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockUi('nothing'));

const MATCH: NearbyMatch = {
  at: 1,
  expires_at: Date.now() + 60 * 60 * 1000,
  action: 'invite',
};

it('stays away after an invite, also when the server missed that', async () => {
  const mockRequest = jest.mocked(API.makeRequestWithSideEffects);
  mockRequest.mockRejectedValue(new Error('500'));
  MatchesStore.setMatches({kuba: MATCH});
  const Screen = NearbyMatchScreen as unknown as React.ComponentType<{
    route: {params: {friendID: string}};
    navigation: {isFocused: () => boolean};
  }>;
  render(
    <Screen
      route={{params: {friendID: 'kuba'}}}
      navigation={{isFocused: () => true}}
    />,
  );
  await act(async () => {
    fireEvent.press(screen.getByTestId('nearby-match-answer'));
    for (let i = 0; i < 20; i++) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.resolve();
    }
  });
  expect(mockRequest).toHaveBeenCalledWith(
    SIDE_EFFECT_REQUEST_COMMANDS.DISMISS_NEARBY_MATCH,
    {deviceId: 'phone', friendId: 'kuba'},
  );
  expect(MatchesStore.getMatches()).toEqual({});

  // The next answer still lists it.
  act(() => MatchesStore.setMatches({kuba: MATCH}));
  expect(MatchesStore.getMatches()).toEqual({});
  expect(screen.getByTestId('nearby-match-body')).toHaveTextContent(
    'nearbyFriends.screen.sent',
  );
});
