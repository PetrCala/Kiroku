/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What the morning recap and the screen of a big release have in the real
 * `AuthScreens`: what opens them is there, and the first touch on any screen ends
 * their chance without taking anything from what's touched. So does the first
 * thing that a screen reader presses.
 */
import {fireEvent, render, screen, within} from '@testing-library/react-native';
import React from 'react';
import AuthScreens from '@libs/Navigation/AppNavigator/AuthScreens';
import * as RecapOpening from '@libs/RecapOpening';
import {RELEASE_NOTES} from '@libs/WhatsNew';
import * as WhatsNewOpening from '@libs/WhatsNew/opening';
import {leaveAppAndComeBack} from '../../utils/appTrips';
import SCREEN_READERS from '../../utils/screenReaders';

type MockReactNative = {
  Text: React.ComponentType<{
    children?: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }>;
};

const mockPress = jest.fn<void, []>();
const mockNextMonth = jest.fn<void, []>();
jest.mock('@react-navigation/stack', () => {
  const {Text} = jest.requireActual<MockReactNative>('react-native');
  const {PressableWithoutFeedback} = jest.requireActual<{
    PressableWithoutFeedback: React.ComponentType<{
      accessibilityLabel: string;
      onPress: () => void;
      testID: string;
    }>;
  }>('@components/Pressable');
  return {
    createStackNavigator: () => ({
      Navigator: () => (
        <>
          <Text onPress={() => mockPress()}>Add a drink</Text>
          <PressableWithoutFeedback
            accessibilityLabel="Next month"
            onPress={() => mockNextMonth()}
            testID="next-month"
          />
        </>
      ),
      Screen: () => null,
    }),
  };
});
jest.mock('@libs/Navigation/guards/MorningRecapGuard', () => {
  const {Text} = jest.requireActual<MockReactNative>('react-native');
  return {__esModule: true, default: () => <Text testID="recap-guard" />};
});
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn()},
}));
// The phone's own, and a pressable asks for it.
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));

// Everything else around the navigator.
jest.mock('@components/CrashReportingSync', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DeletedSessionBar/FloatingDeletedSessionBar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/GroupListSync', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeldDrinkRemovalSync', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeldSessionDeleteSync', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Nearby/NearbyBanner', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Nearby/NearbyManager', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OwnSessionHistorySync', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/PushNotifications/PushNotificationManager', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/RecapEndedBar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/RefusedWriteAlert', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/WhatsNew/WhatsNewHost', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<{children: React.ReactNode; testID: string}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({children}: {children: React.ReactNode}) => (
      <View testID="whats-new-host">{children}</View>
    ),
  };
});
jest.mock('@libs/Navigation/guards/OnboardingGuard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@libs/Navigation/guards/PendingFriendInviteGuard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@libs/Navigation/guards/TermsReConsentGuard', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock(
  '@libs/Navigation/AppNavigator/Navigators/BottomTabNavigator',
  () => ({
    __esModule: true,
    default: () => null,
  }),
);
jest.mock(
  '@libs/Navigation/AppNavigator/Navigators/OnboardingModalNavigator',
  () => ({
    __esModule: true,
    default: () => null,
  }),
);
jest.mock(
  '@libs/Navigation/AppNavigator/Navigators/RightModalNavigator',
  () => ({
    __esModule: true,
    default: () => null,
  }),
);
jest.mock('@components/PlusAds/PlusFullScreenHost', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@libs/Navigation/AppNavigator/ModalStackNavigators', () => ({
  DayOverviewModalStackNavigator: () => null,
  SessionsCalendarModalStackNavigator: () => null,
}));
jest.mock(
  '@libs/Navigation/AppNavigator/getRootNavigatorScreenOptions',
  () => ({
    __esModule: true,
    default: () => ({onboardingModalNavigator: () => ({})}),
  }),
);
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'account-a'}}}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({parseStyleFromFunction: () => undefined}),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({rootNavigatorContainerStyles: () => ({})}),
}));
jest.mock('@hooks/useResponsiveLayout', () => ({
  __esModule: true,
  default: () => ({shouldUseNarrowLayout: true}),
}));
jest.mock('@hooks/useAutoUpdateTimezone', () => ({
  __esModule: true,
  default: () => {},
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@hooks/useLiveActivity', () => ({
  __esModule: true,
  default: () => {},
}));
jest.mock('@hooks/useLiveSessionColdStart', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@userActions/App', () => ({
  openApp: () => {},
  setUpPoliciesAndNavigate: () => {},
}));
jest.mock('@userActions/Modal', () => ({}));
jest.mock('@userActions/Reconnect', () => ({
  subscribeToReconnect: () => () => {},
}));
jest.mock('@userActions/User', () => ({
  subscribeToUserEvents: () => {},
  subscribeToConfigEvents: () => {},
}));
jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {start: () => {}, end: () => {}},
}));
jest.mock('@libs/Pusher/pusher', () => ({
  init: () => Promise.resolve(),
  disconnect: () => {},
  registerCustomAuthorizer: () => {},
}));
jest.mock('@libs/Pusher/kirokuAuthorizer', () => ({
  __esModule: true,
  default: () => {},
}));
jest.mock('@libs/ApiUtils', () => ({getKirokuApiRoot: () => ''}));

beforeEach(() => {
  mockPress.mockClear();
  mockNextMonth.mockClear();
  leaveAppAndComeBack();
  render(<AuthScreens />);
});

it('has the guard', () => {
  expect(screen.getByTestId('recap-guard', {hidden: true})).toBeTruthy();
});

it("has every screen under a big release's own", () => {
  const host = screen.getByTestId('whats-new-host', {hidden: true});
  expect(within(host).getByText('Add a drink')).toBeTruthy();
});

/** A finger goes down on the button. */
function touchButton(): void {
  // React Native asks every view around the touched one, the outermost first,
  // whether it wants the touch for itself.
  type Asks = {onStartShouldSetResponderCapture?: () => boolean};
  const answers: boolean[] = [];
  let node = screen.getByText('Add a drink').parent;
  while (node) {
    const ask = (node.props as Asks).onStartShouldSetResponderCapture;
    if (ask) {
      answers.push(ask());
    }
    node = node.parent;
  }
  expect(answers.length).toBeGreaterThan(0);
  expect(answers).not.toContain(true);
}

it('notices a touch on any screen, which still gets it', () => {
  expect(RecapOpening.getChance()).toBe('waiting');
  touchButton();
  expect(RecapOpening.getChance()).toBe('over');

  fireEvent.press(screen.getByText('Add a drink'));
  expect(mockPress).toHaveBeenCalledTimes(1);
});

it.each([
  ['by itself', WhatsNewOpening.open],
  ['from the test tools', WhatsNewOpening.openForTest],
])("takes a release's screen away that slides in %s", (_name, open) => {
  RecapOpening.startCounting();
  open(RELEASE_NOTES[0]);
  expect(WhatsNewOpening.getShown()?.stage).toBe('coming');
  touchButton();
  expect(WhatsNewOpening.getShown()).toBeUndefined();

  fireEvent.press(screen.getByText('Add a drink'));
  expect(mockPress).toHaveBeenCalledTimes(1);
});

// Neither has a touch that the screens could notice. This one opens nothing and
// leads nowhere, so nothing else would call the two off.
describe.each(SCREEN_READERS)('the month changed with %s', (_name, press) => {
  afterEach(() => {
    expect(mockNextMonth).toHaveBeenCalledTimes(1);
  });

  it('ends the chance that the recap and the screen of a release wait for', () => {
    RecapOpening.startCounting();
    expect(RecapOpening.getChance()).toBe('waiting');
    press('next-month');
    expect(RecapOpening.getChance()).toBe('over');

    WhatsNewOpening.open(RELEASE_NOTES[0]);
    expect(WhatsNewOpening.getShown()).toBeUndefined();
  });

  it('changes nothing for a recap that is opening, as a touch does not', () => {
    RecapOpening.markOpened();
    press('next-month');
    expect(RecapOpening.getChance()).toBe('opened');
  });

  it.each([
    ['by itself', WhatsNewOpening.open],
    ['from the test tools', WhatsNewOpening.openForTest],
  ])("takes a release's screen away that slides in %s", (_way, open) => {
    RecapOpening.startCounting();
    open(RELEASE_NOTES[0]);
    expect(WhatsNewOpening.getShown()?.stage).toBe('coming');
    press('next-month');
    expect(WhatsNewOpening.getShown()).toBeUndefined();
    // So it can't count as seen once the slide would have ended.
    expect(WhatsNewOpening.arrive()).toBe(false);
  });

  it("leaves a release's screen alone that is up", () => {
    RecapOpening.startCounting();
    WhatsNewOpening.open(RELEASE_NOTES[0]);
    WhatsNewOpening.arrive();
    press('next-month');
    expect(WhatsNewOpening.getShown()?.stage).toBe('up');
    WhatsNewOpening.remove();
  });
});
