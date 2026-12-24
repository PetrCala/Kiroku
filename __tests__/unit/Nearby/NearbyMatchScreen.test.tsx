/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import useMissingProfiles from '@hooks/useMissingProfiles';
import Navigation from '@libs/Navigation/Navigation';
import NearbyMatchScreen from '@screens/Nearby/NearbyMatchScreen';
import * as Nearby from '@userActions/Nearby';
import {shareWithFriends} from '@userActions/SharedSessionJoin';
import ONYXKEYS from '@src/ONYXKEYS';
import type {NearbyMatch} from '@src/types/onyx';

const KUBA = 'kuba';

let mockMatch: NearbyMatch | undefined;
let mockIsFriend = true;
let mockPicked = ['kuba'];
let mockIsEnabled = true;
let mockIsOffline = false;
let mockOnyx: Record<string, unknown> = {};
/** Whether this screen is the one the user looks at. */
let isFocused = true;

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key]],
  };
});
jest.mock('@hooks/useNearbyMatches', () => ({
  __esModule: true,
  default: () =>
    mockMatch
      ? [{friendID: 'kuba', match: mockMatch, isFriend: mockIsFriend}]
      : [],
}));
jest.mock('@hooks/useNearbyFriends', () => ({
  __esModule: true,
  default: () => ({liveSessionID: 'mine', pickedFriendIDs: mockPicked}),
}));
jest.mock('@hooks/useNearbyFriendsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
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
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useSharedSessionToLeave', () => ({
  __esModule: true,
  default: ({
    namedSessionId,
    isNeeded,
  }: {
    namedSessionId?: string;
    isNeeded?: boolean;
  }) =>
    isNeeded && namedSessionId
      ? {sessionId: namedSessionId, notice: `leave ${namedSessionId}`}
      : undefined,
}));
jest.mock('@userActions/SharedSession', () => ({
  getCurrentSharedSessionId: (error: {currentSessionId?: string}) =>
    error.currentSessionId,
}));
jest.mock('@userActions/SharedSessionJoin', () => ({
  shareWithFriends: jest.fn(),
  getJoinErrorKind: (error: {kind?: string}) => error.kind ?? 'unknown',
}));
jest.mock('@userActions/Nearby', () => ({
  askToJoinNearbyFriend: jest.fn(),
  dismissNearbyMatch: jest.fn(),
  finishNearbyMatch: jest.fn(() => Promise.resolve()),
  turnOffNearbyFriend: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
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
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: () => <Text>not found</Text>};
});

const mockShare = jest.mocked(shareWithFriends);
const mockAsk = jest.mocked(Nearby.askToJoinNearbyFriend);
const mockDismiss = jest.mocked(Nearby.dismissNearbyMatch);
const mockFinish = jest.mocked(Nearby.finishNearbyMatch);
const mockGoBack = jest.mocked(Navigation.goBack);

const match = (changes: Partial<NearbyMatch> = {}): NearbyMatch => ({
  at: 1,
  expires_at: 2,
  action: 'invite',
  ...changes,
});

const Screen = NearbyMatchScreen as unknown as React.ComponentType<{
  route: {params: {friendID?: string}};
  navigation: unknown;
}>;
const screenOf = (friendID: string) => (
  <Screen
    route={{params: {friendID}}}
    navigation={{isFocused: () => isFocused}}
  />
);
const renderScreen = () => render(screenOf(KUBA));

const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
    await Promise.resolve();
  });
const answer = () => screen.getByTestId('nearby-match-answer');
const body = () => screen.getByTestId('nearby-match-body');

beforeEach(() => {
  jest.clearAllMocks();
  mockMatch = match();
  mockIsFriend = true;
  mockPicked = [KUBA];
  mockIsEnabled = true;
  mockIsOffline = false;
  isFocused = true;
  mockOnyx = {
    [ONYXKEYS.USER_DATA_LIST]: {kuba: {profile: {display_name: 'Kuba'}}},
  };
  mockShare.mockResolvedValue({[KUBA]: 'invited'});
  mockAsk.mockResolvedValue(undefined);
  mockDismiss.mockResolvedValue(undefined);
});

it('is not found with the feature off', () => {
  mockIsEnabled = false;
  renderScreen();
  expect(screen.getByText('not found')).toBeTruthy();
});

it('invites into the user own session, and says it is sent', async () => {
  renderScreen();
  expect(answer()).toHaveTextContent(/screen.invite:{"displayName":"Kuba"}/);
  await press('nearby-match-answer');
  expect(mockShare).toHaveBeenCalledWith('mine', [KUBA], undefined);
  expect(mockFinish).toHaveBeenCalledWith(KUBA);
  // The answered match is gone by now, and the screen still says what happened.
  mockMatch = undefined;
  screen.rerender(screenOf(KUBA));
  expect(body()).toHaveTextContent('nearbyFriends.screen.sent');
  await press('nearby-match-done');
  expect(mockGoBack).toHaveBeenCalled();
});

it('names the session the invite leaves, and leaves it on the next tap', async () => {
  mockShare.mockRejectedValueOnce(
    Object.assign(new Error('409'), {currentSessionId: 'other'}),
  );
  renderScreen();
  await press('nearby-match-answer');
  expect(screen.getByTestId('nearby-match-leave')).toHaveTextContent(
    'leave other',
  );
  expect(mockFinish).not.toHaveBeenCalled();
  await press('nearby-match-answer');
  expect(mockShare).toHaveBeenLastCalledWith('mine', [KUBA], 'other');
});

it('says when the friend cannot be invited', async () => {
  mockShare.mockResolvedValue({[KUBA]: 'unable'});
  renderScreen();
  await press('nearby-match-answer');
  expect(screen.getByTestId('nearby-match-error')).toHaveTextContent(
    'nearbyFriends.screen.cannotInvite',
  );
  expect(mockFinish).not.toHaveBeenCalled();
});

it('says when the invite failed, and can try again', async () => {
  mockShare.mockRejectedValueOnce(new Error('500'));
  renderScreen();
  await press('nearby-match-answer');
  expect(screen.getByTestId('nearby-match-error')).toBeTruthy();
  await press('nearby-match-answer');
  expect(body()).toHaveTextContent('nearbyFriends.screen.sent');
});

it('asks to join a friend who is in a shared session', async () => {
  mockMatch = match({action: 'ask'});
  renderScreen();
  expect(answer()).toHaveTextContent('nearbyFriends.screen.ask');
  await press('nearby-match-answer');
  expect(mockAsk).toHaveBeenCalledWith(KUBA);
  expect(mockShare).not.toHaveBeenCalled();
});

it('waits after an ask, with nothing more to press', () => {
  mockMatch = match({action: 'ask', asked_by_me: true});
  renderScreen();
  expect(body()).toHaveTextContent('nearbyFriends.screen.asked');
  expect(screen.queryByTestId('nearby-match-answer')).toBeNull();
  expect(screen.getByTestId('nearby-match-done')).toBeTruthy();
});

it('lets in a friend who asked, with the same invite', async () => {
  mockMatch = match({asked_by_friend: true});
  renderScreen();
  expect(answer()).toHaveTextContent(/screen.letIn:{"displayName":"Kuba"}/);
  await press('nearby-match-answer');
  expect(mockShare).toHaveBeenCalledWith('mine', [KUBA], undefined);
});

it('offers only the ways out once their session is over', () => {
  mockMatch = match({ended: true});
  renderScreen();
  expect(body()).toHaveTextContent('nearbyFriends.screen.endedBody');
  expect(screen.queryByTestId('nearby-match-answer')).toBeNull();
  // There is nothing to say "Not now" to.
  expect(screen.getByTestId('nearby-match-not-now')).toHaveTextContent(
    'nearbyFriends.match.dismiss',
  );
  expect(screen.getByTestId('nearby-match-stop')).toBeTruthy();
});

it('no longer says that they would like to join once that is over', () => {
  mockMatch = match({asked_by_friend: true, ended: true});
  renderScreen();
  expect(screen.queryByText(/nearbyFriends\.match\.askedTitle/)).toBeNull();
  expect(
    screen.getByText('nearbyFriends.match.title:{"displayName":"Kuba"}'),
  ).toBeTruthy();
  expect(body()).toHaveTextContent('nearbyFriends.screen.endedBody');
  expect(screen.queryByTestId('nearby-match-answer')).toBeNull();
});

it('offers only Dismiss for somebody who is no longer a friend', async () => {
  mockIsFriend = false;
  mockMatch = match({ended: true});
  mockOnyx = {[ONYXKEYS.USER_DATA_LIST]: {}};
  renderScreen();
  expect(useMissingProfiles).toHaveBeenLastCalledWith([]);
  expect(screen.getByText('nearbyFriends.match.titleGeneric')).toBeTruthy();
  expect(body()).toHaveTextContent('nearbyFriends.screen.endedBody');
  expect(screen.queryByTestId('nearby-match-answer')).toBeNull();
  expect(screen.queryByTestId('nearby-match-stop')).toBeNull();
  await press('nearby-match-not-now');
  expect(mockDismiss).toHaveBeenCalledWith(KUBA);
  expect(mockGoBack).toHaveBeenCalled();
});

it('has nothing to stop for a friend who left and came back', () => {
  // The pick went with the friendship.
  mockPicked = [];
  mockMatch = match({ended: true});
  renderScreen();
  expect(body()).toHaveTextContent('nearbyFriends.screen.endedBody');
  expect(screen.getByTestId('nearby-match-not-now')).toBeTruthy();
  expect(screen.queryByTestId('nearby-match-stop')).toBeNull();
});

it('says that the notice is gone', () => {
  mockMatch = undefined;
  renderScreen();
  expect(screen.getByTestId('nearby-match-gone')).toBeTruthy();
  expect(screen.getByTestId('nearby-match-done')).toBeTruthy();
  expect(screen.queryByTestId('nearby-match-answer')).toBeNull();
});

it('"Not now" closes the screen, unless it did not get through', async () => {
  mockDismiss.mockRejectedValueOnce(new Error('500'));
  renderScreen();
  expect(screen.getByTestId('nearby-match-not-now')).toHaveTextContent(
    'nearbyFriends.match.notNow',
  );
  await press('nearby-match-not-now');
  expect(screen.getByTestId('nearby-match-error')).toBeTruthy();
  expect(mockGoBack).not.toHaveBeenCalled();
  await press('nearby-match-not-now');
  expect(mockGoBack).toHaveBeenCalledTimes(1);
});

describe('an answer that comes after the user has left', () => {
  /** Press a button whose request is answered when the test says so. */
  const pressAndWait = async <T,>(
    testID: string,
    mockRequestWith: (request: Promise<T>) => void,
  ) => {
    let answerRequest: (value: T) => void = () => {};
    mockRequestWith(
      new Promise<T>(resolve => {
        answerRequest = resolve;
      }),
    );
    renderScreen();
    await press(testID);
    return (value: T) =>
      act(async () => {
        answerRequest(value);
        for (let i = 0; i < 5; i++) {
          // eslint-disable-next-line no-await-in-loop
          await Promise.resolve();
        }
      });
  };

  const pressNotNow = () =>
    pressAndWait<void>('nearby-match-not-now', request =>
      mockDismiss.mockReturnValueOnce(request),
    );

  it('does not close what they opened over it', async () => {
    const settle = await pressNotNow();
    isFocused = false;
    mockMatch = undefined;
    await settle(undefined);
    expect(mockGoBack).not.toHaveBeenCalled();
    // Coming back, they don't find it still at work.
    expect(screen.getByTestId('nearby-match-gone')).toBeTruthy();
    expect(screen.getByTestId('nearby-match-done')).toBeTruthy();
  });

  it('does not close the screen they went back to', async () => {
    const settle = await pressNotNow();
    // The next friend's screen may have the focus this one had.
    screen.unmount();
    await settle(undefined);
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('does not close another friend opened in its place', async () => {
    const settle = await pressNotNow();
    screen.rerender(screenOf('eva'));
    await settle(undefined);
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('closes nothing after an invite either, and the card still goes', async () => {
    const settle = await pressAndWait<
      Awaited<ReturnType<typeof shareWithFriends>>
    >('nearby-match-answer', request => mockShare.mockReturnValueOnce(request));
    screen.unmount();
    await settle({[KUBA]: 'invited'});
    expect(mockFinish).toHaveBeenCalledWith(KUBA);
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('closes nothing after an ask either', async () => {
    mockMatch = match({action: 'ask'});
    const settle = await pressAndWait<void>('nearby-match-answer', request =>
      mockAsk.mockReturnValueOnce(request),
    );
    isFocused = false;
    await settle(undefined);
    expect(mockGoBack).not.toHaveBeenCalled();
  });
});

it.each<[string, Partial<NearbyMatch>]>([
  ['inviting', {}],
  ['asking', {action: 'ask'}],
  ['letting them in', {asked_by_friend: true}],
])('shows the match offline, and why %s has to wait', (_name, changes) => {
  mockIsOffline = true;
  mockMatch = match(changes);
  renderScreen();
  expect(
    screen.getByText(/nearbyFriends\.match\.(title|askedTitle):/),
  ).toBeTruthy();
  expect(body()).toBeTruthy();
  expect(screen.getByTestId('nearby-match-offline')).toHaveTextContent(
    'common.thisFeatureRequiresInternet',
  );
  expect(answer()).toBeDisabled();
});

it('stops matching with the friend, offline too', async () => {
  mockIsOffline = true;
  renderScreen();
  expect(screen.getByTestId('nearby-match-offline')).toBeTruthy();
  await press('nearby-match-answer');
  expect(mockShare).not.toHaveBeenCalled();
  await press('nearby-match-stop');
  expect(Nearby.turnOffNearbyFriend).toHaveBeenCalledWith(KUBA);
  expect(mockGoBack).toHaveBeenCalled();
});

it('sends one invite for two quick taps', async () => {
  renderScreen();
  await act(async () => {
    const button = answer();
    fireEvent.press(button);
    fireEvent.press(button);
    await Promise.resolve();
  });
  expect(mockShare).toHaveBeenCalledTimes(1);
});
