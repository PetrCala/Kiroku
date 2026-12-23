/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable @typescript-eslint/unbound-method -- references to mocked methods are read-only assertions, not actual call sites */
/* eslint-disable rulesdir/no-api-in-views -- this test drives the mocked API pipeline under the screen; it is not a view */

/**
 * Picking a username, from the form to the API: a name the server turns down
 * has to be said on the screen, and anything else must not hold up onboarding.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import HttpsError from '@libs/Errors/HttpsError';
import Navigation from '@libs/Navigation/Navigation';
import DisplayNameScreen from '@screens/Onboarding/DisplayNameScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import SCREENS from '@src/SCREENS';

const mockUser = {uid: 'uid-1'};
const mockAuth = {currentUser: mockUser};

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    disconnect: jest.fn(),
    update: jest.fn(() => Promise.resolve()),
    merge: jest.fn(() => Promise.resolve()),
    set: jest.fn(() => Promise.resolve()),
    METHOD: {MERGE: 'merge', SET: 'set'},
  },
  useOnyx: () => [undefined],
}));
jest.mock('@libs/API', () => ({
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
  read: jest.fn(),
}));
jest.mock('@libs/Network/SequentialQueue', () => ({flush: jest.fn()}));
jest.mock('firebase/auth', () => ({
  updateProfile: jest.fn(() => Promise.resolve()),
  EmailAuthProvider: {},
  GoogleAuthProvider: {},
  OAuthProvider: jest.fn(),
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => mockAuth,
}));
jest.mock('@libs/OAuthCredential', () => ({getOAuthCredential: jest.fn()}));
jest.mock('@userActions/Nearby', () => ({readNearbyMatches: jest.fn()}));
jest.mock('@userActions/Session', () => ({}));
jest.mock('@userActions/Profile', () => ({fetchUserProfiles: jest.fn()}));
jest.mock('@userActions/OnyxUpdates', () => ({}));
jest.mock('@libs/Pusher/pusher', () => ({TYPE: {}}));
jest.mock('@libs/PusherUtils', () => ({__esModule: true, default: {}}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn(), alert: jest.fn()},
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {dismissModal: jest.fn()},
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: mockUser}}),
}));
let mockProfile: {display_name: string; username_chosen?: boolean};
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({profile: mockProfile}),
}));
let mockIsFirstRunSetupEnabled = false;
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) =>
    flag === 'FIRST_RUN_SETUP' && mockIsFirstRunSetupEnabled,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@components/OnboardingScreenLayout', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/TextInput', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Form/InputWrapper', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({defaultValue}: {defaultValue: string}) => (
      <Text>field: {defaultValue}</Text>
    ),
  };
});
jest.mock('@components/Form/FormProvider', () => {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      children,
      onSubmit,
    }: {
      children: React.ReactNode;
      onSubmit: (values: Record<string, string>) => void;
    }) => (
      <>
        {children}
        <Pressable
          accessibilityRole="button"
          onPress={() => onSubmit({username: 'janedoe'})}>
          <Text>submit</Text>
        </Pressable>
      </>
    ),
  };
});

const mockedRequest = jest.mocked(API.makeRequestWithSideEffects);
const mockedWrite = jest.mocked(API.write);

const ERROR = 'pickUsernameScreen.error.generic';

/** Let the promise chains run out. */
async function settle() {
  await act(async () => {
    for (let i = 0; i < 20; i++) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise(resolve => {
        process.nextTick(resolve);
      });
    }
  });
}

const navigate = jest.fn();

async function submit() {
  const Screen = DisplayNameScreen as unknown as React.ComponentType<{
    navigation: {navigate: typeof navigate};
  }>;
  render(<Screen navigation={{navigate}} />);
  fireEvent.press(screen.getByText('submit'));
  await settle();
}

/** The commands handed to the persisted queue. */
function queued(): string[] {
  return mockedWrite.mock.calls.map(([command]) => command);
}

function serverAnswers(status: string) {
  mockedRequest.mockRejectedValue(new HttpsError({message: 'no', status}));
}

describe('picking a username during onboarding', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuth.currentUser = mockUser;
    mockProfile = {display_name: 'jane'};
    mockIsFirstRunSetupEnabled = false;
    mockedRequest.mockResolvedValue({jsonCode: 200});
  });

  it('keeps the user on the screen and says so when the server refuses it', async () => {
    serverAnswers('400');

    await submit();

    expect(screen.getByText(ERROR)).toBeTruthy();
    // What they typed is still in the field, ready to be changed.
    expect(screen.getByText('field: janedoe')).toBeTruthy();
    expect(Navigation.dismissModal).not.toHaveBeenCalled();
    expect(queued()).not.toContain(WRITE_COMMANDS.SET_USERNAME);
    expect(queued()).not.toContain(WRITE_COMMANDS.COMPLETE_ONBOARDING);
  });

  it('finishes onboarding once the server has taken it', async () => {
    await submit();

    expect(mockedRequest).toHaveBeenCalledWith(WRITE_COMMANDS.SET_USERNAME, {
      username: 'janedoe',
    });
    expect(Onyx.update).toHaveBeenCalledWith([
      expect.objectContaining({
        key: ONYXKEYS.USER_DATA_LIST,
        value: {
          'uid-1': {profile: {display_name: 'janedoe', username_chosen: true}},
        },
      }),
    ]);
    expect(queued()).not.toContain(WRITE_COMMANDS.SET_USERNAME);
    expect(queued()).toContain(WRITE_COMMANDS.COMPLETE_ONBOARDING);
    expect(Navigation.dismissModal).toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('queues the name and carries on when the server never answers', async () => {
    jest.useFakeTimers({doNotFake: ['nextTick']});
    mockedRequest.mockReturnValue(new Promise(() => {}));

    await submit();
    expect(Navigation.dismissModal).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(10 * 1000);
    });
    await settle();

    expect(queued()).toContain(WRITE_COMMANDS.SET_USERNAME);
    expect(Navigation.dismissModal).toHaveBeenCalled();
    jest.useRealTimers();
  });

  it.each(['500', '429', undefined])(
    'queues the name and carries on when the request fails with status %s',
    async status => {
      mockedRequest.mockRejectedValue(
        status
          ? new HttpsError({message: 'no', status})
          : new TypeError('Failed to fetch'),
      );

      await submit();

      expect(queued()).toContain(WRITE_COMMANDS.SET_USERNAME);
      expect(Navigation.dismissModal).toHaveBeenCalled();
      expect(screen.queryByText(ERROR)).toBeNull();
    },
  );

  // Whatever is queued now goes out as whoever is signed in.
  it('leaves the next account alone when the login ended meanwhile', async () => {
    mockedRequest.mockImplementation(() => {
      mockAuth.currentUser = {uid: 'uid-2'};
      return Promise.reject(new TypeError('Failed to fetch'));
    });

    await submit();

    expect(queued()).toEqual([]);
    expect(Navigation.dismissModal).not.toHaveBeenCalled();
  });

  describe('with the usual drinks step after it', () => {
    beforeEach(() => {
      mockIsFirstRunSetupEnabled = true;
    });

    /** The step after this one ends onboarding, not this one. */
    function expectNextStep() {
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith(SCREENS.ONBOARDING.USUAL_DRINKS);
      expect(queued()).not.toContain(WRITE_COMMANDS.COMPLETE_ONBOARDING);
      expect(Navigation.dismissModal).not.toHaveBeenCalled();
    }

    it('saves the name and goes on without ending onboarding', async () => {
      await submit();

      expect(mockedRequest).toHaveBeenCalledWith(WRITE_COMMANDS.SET_USERNAME, {
        username: 'janedoe',
      });
      expectNextStep();
    });

    it('stays when the server refuses the name', async () => {
      serverAnswers('400');

      await submit();

      expect(screen.getByText(ERROR)).toBeTruthy();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('goes on without saving a name that is saved already', async () => {
      mockProfile = {display_name: 'janedoe', username_chosen: true};

      await submit();

      expect(mockedRequest).not.toHaveBeenCalled();
      expect(queued()).toEqual([]);
      expectNextStep();
    });

    it('saves the suggested name, which nobody has chosen yet', async () => {
      mockProfile = {display_name: 'janedoe', username_chosen: false};

      await submit();

      expect(mockedRequest).toHaveBeenCalledTimes(1);
      expectNextStep();
    });
  });
});
