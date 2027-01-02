/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- the test stands in for the server and for storage, it is not a view */

/**
 * The profile of somebody who isn't a friend, on real Onyx and with the real
 * friend actions. Only the server is made up: like the real one, it gives the
 * preferences and the sessions of a person to their friends and to nobody else.
 * Of the list of friends it gives somebody who isn't one only what they share.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ReactNode} from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import * as API from '@libs/API';
import {READ_COMMANDS, WRITE_COMMANDS} from '@libs/API/types';
import Navigation from '@libs/Navigation/Navigation';
import ProfileScreen from '@screens/Profile/ProfileScreen';
import ONYXKEYS from '@src/ONYXKEYS';
import settleTurns from '../../utils/settleTurns';

const ME = 'me';
const ANN = 'ann';

const DECLINE = 'Decline the friend request';
const ACCEPT = 'Accept the friend request';
const PRIVATE = 'Private profile';
const NOT_LOADED = "Couldn't load this profile";
const NO_SESSIONS = "Couldn't load the sessions";
const TRY_AGAIN = 'Try again';
const HIDDEN_NOTE = "This friend can't see your drinking sessions.";

type MockProps = {
  children?: ReactNode;
  text?: string;
  title?: string;
  onPress?: () => void;
  disabled?: boolean;
  isDisabled?: boolean;
  accessibilityLabel?: string;
};
type MockElements = {
  Pressable: React.ElementType;
  Text: React.ElementType;
  View: React.ElementType;
};

let mockIsOffline = false;

const PREFERENCES = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {beer: 1},
};

const LOGGED_AT = Date.now();
const SESSION = {
  id: 's1',
  start_time: LOGGED_AT,
  drinks: {[LOGGED_AT]: {beer: 3}},
};

/** What the screen does when the connection is back. */
const mockOnReconnect = new Set<() => void>();

/** Every text the screen has asked for, a passing one too. */
const mockTranslated: unknown[] = [];

jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => true,
  createNavigationContainerRef: () => ({}),
}));
jest.mock('@context/global/FirebaseContext', () => {
  const auth = {currentUser: {uid: 'me'}};
  return {__esModule: true, useFirebase: () => ({auth})};
});
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  __esModule: true,
  getFirebaseAuth: () => ({currentUser: {uid: 'me'}}),
}));
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () =>
    jest
      .requireActual<{
        useOnyx: (key: string) => [unknown];
      }>('react-native-onyx')
      .useOnyx('userDataList')[0],
}));
// The friend menu is the real one, without nearby friends in it.
jest.mock('@hooks/useNearbyFriends', () => ({
  __esModule: true,
  default: () => ({isAvailable: false, isOn: false, pickedFriendIDs: []}),
}));
jest.mock('@userActions/Nearby', () => ({__esModule: true}));
jest.mock('@hooks/useNetwork', () => {
  const {useEffect} = jest.requireActual<typeof React>('react');
  return {
    __esModule: true,
    default: function useNetwork({
      onReconnect,
    }: {onReconnect?: () => void} = {}) {
      useEffect(() => {
        if (!onReconnect) {
          return undefined;
        }
        mockOnReconnect.add(onReconnect);
        return () => {
          mockOnReconnect.delete(onReconnect);
        };
      });
      return {isOffline: mockIsOffline};
    },
  };
});
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    preferredLocale: 'en',
    translate: (...args: unknown[]) => {
      mockTranslated.push(args[0]);
      return jest
        .requireActual<{
          translate: (...all: unknown[]) => string;
        }>('@libs/Localize')
        .translate('en', ...args);
    },
  }),
}));
let mockAreSuggestionsOn = false;
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) =>
    flag === 'FRIEND_SUGGESTIONS' && mockAreSuggestionsOn,
}));
jest.mock('@libs/Notification/PushNotification', () => ({
  __esModule: true,
  default: {requestPromptIfNeeded: jest.fn()},
}));
jest.mock('@hooks/useReadyAfterScreenTransition', () => ({
  __esModule: true,
  default: () => ({isReady: true, onEntryTransitionEnd: () => {}}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 393, windowHeight: 852}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));
jest.mock('@libs/API', () => ({
  __esModule: true,
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
}));

jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: MockProps) => children,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: MockProps) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => {
  const {Text, View} = jest.requireActual<MockElements>('react-native');
  return {
    __esModule: true,
    default: ({
      title,
      customRightButton,
    }: MockProps & {customRightButton?: React.ReactNode}) => (
      <View>
        <Text testID="title">{title}</Text>
        {customRightButton}
      </View>
    ),
  };
});
jest.mock('@components/Button', () => {
  const {Pressable, Text} = jest.requireActual<MockElements>('react-native');
  return {
    __esModule: true,
    default: ({text, onPress, isDisabled, accessibilityLabel}: MockProps) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        disabled={!!isDisabled}
        onPress={onPress}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@components/PopoverMenu', () => {
  const {Text} = jest.requireActual<MockElements>('react-native');
  type Menu = {
    isVisible: boolean;
    headerText: string;
    menuItems: Array<{text: string}>;
  };
  return {
    __esModule: true,
    default: ({isVisible, headerText, menuItems}: Menu) =>
      isVisible
        ? [headerText, ...menuItems.map(({text}) => text)].map(text => (
            <Text key={text} testID="menu">
              {text}
            </Text>
          ))
        : null,
  };
});
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/MessagesRow', () => {
  const {Text} = jest.requireActual<MockElements>('react-native');
  return {
    __esModule: true,
    default: ({messages}: {messages: Record<string, string>}) => (
      <Text testID="error">{Object.values(messages).join()}</Text>
    ),
  };
});
jest.mock('@components/Social/ProfileOverview', () => ({
  __esModule: true,
  default: () => null,
}));
// The month card is the real one, without what a profile doesn't show of it.
jest.mock('@components/Charts/PeriodBarList', () => ({
  __esModule: true,
  PeriodBarList: () => null,
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<MockElements>('react-native');
  return {
    __esModule: true,
    PressableWithFeedback: () => null,
    PressableWithoutFeedback: ({
      accessibilityLabel,
      onPress,
    }: {
      accessibilityLabel: string;
      onPress: () => void;
    }) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
      />
    ),
  };
});
// The list of sessions is left out: what's above it is the profile.
jest.mock('@components/SessionFeed/ProfileSessionFeed', () => ({
  __esModule: true,
  default: ({header}: {header: React.ReactNode}) => header,
}));
jest.mock('@components/Skeleton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionsCalendar', () => {
  const {Text} = jest.requireActual<MockElements>('react-native');
  return {
    __esModule: true,
    default: ({
      drinkingSessionData,
    }: {
      drinkingSessionData?: Record<string, unknown>;
    }) => (
      <Text testID="calendar">
        {Object.keys(drinkingSessionData ?? {}).join()}
      </Text>
    ),
  };
});
jest.mock(
  '@components/SessionsCalendar/SessionsCalendarCompactSkeleton',
  () => {
    const {Text} = jest.requireActual<MockElements>('react-native');
    return {
      __esModule: true,
      default: () => <Text testID="skeleton">...</Text>,
    };
  },
);
jest.mock('@components/FlexibleLoadingIndicator', () => {
  const {Text} = jest.requireActual<MockElements>('react-native');
  return {__esModule: true, default: () => <Text testID="loading">...</Text>};
});
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));

type OnyxData = Record<
  'optimisticData' | 'successData' | 'failureData',
  OnyxUpdate[]
>;

type Write = typeof API.write;
type Read = typeof API.makeRequestWithSideEffects;

const mockedWrite = jest.mocked(API.write);
const mockedRead = jest.mocked(API.makeRequestWithSideEffects);

/** Whether the server has the two of them as friends. */
let areFriends = false;

/** What a read gets when the server gives no answer, if it gives none. */
let noAnswer: {value: unknown} | undefined;

/** The same for the read of the sessions alone. */
let noSessionsAnswer: {value: unknown} | undefined;

/** The friends they share, which the server names to anybody. */
let commonFriends: Record<string, true> | null = null;

/** Whether she has logged anything. */
let hasSessions = true;

/** Whether she shares her drinking with her friends. */
let isSharing = true;

/** What the server waits for before it gives the preferences. */
let preferencesAreReady: Promise<void> = Promise.resolve();

/** What the server waits for before it gives the sessions. */
let sessionsAreReady: Promise<void> = Promise.resolve();

const mergeUsers = (users: Record<string, unknown>) =>
  Onyx.merge(ONYXKEYS.USER_DATA_LIST, users as never);

/** What the app has written, first to last. */
const written = () =>
  mockedWrite.mock.calls.map(([command, parameters]) => [command, parameters]);

/** The server's answer to the last write. */
async function answerWrite(outcome: 'successData' | 'failureData') {
  const data = mockedWrite.mock.calls.at(-1)?.[2] as unknown as OnyxData;
  await act(() => Onyx.update(data[outcome]));
  await settleTurns();
}

async function open(
  me: Record<string, unknown>,
  ann?: Record<string, unknown>,
) {
  await Onyx.multiSet({
    [ONYXKEYS.USER_DATA_LIST]: {
      [ME]: {profile: {display_name: 'Me', photo_url: ''}, ...me},
      [ANN]: {profile: {display_name: 'Ann', photo_url: ''}, ...ann},
    },
  });
  const profile = (userID = ANN) => {
    const props = {
      route: {params: {userID}},
    } as unknown as React.ComponentProps<typeof ProfileScreen>;
    // eslint-disable-next-line react/jsx-props-no-spreading
    return <ProfileScreen {...props} />;
  };
  const view = render(profile());
  await settleTurns();
  return {
    unmount: view.unmount,
    rerender: async () => {
      view.rerender(profile());
      await settleTurns();
    },
    /** The same screen, with somebody else on it. */
    show: async (userID: string) => {
      view.rerender(profile(userID));
      await settleTurns();
    },
  };
}

const title = () => screen.getByTestId('title').props.children as string;
const press = (label: string) => fireEvent.press(screen.getByLabelText(label));

/** The heading of the Manage menu, then what it offers. */
function menu() {
  press('Manage');
  return screen
    .getAllByTestId('menu')
    .map(({props}) => props.children as string);
}

function expectNoAnswer() {
  expect(screen.queryByLabelText(ACCEPT)).toBeNull();
  expect(screen.queryByLabelText(DECLINE)).toBeNull();
}

/** The number the month card has under a label. */
function month(label: 'Units' | 'Sessions' | 'Alcohol-free') {
  const texts = screen
    .getAllByText(/./)
    .map(({props}) => [props.children as unknown].flat().join(''));
  return texts[texts.indexOf(label) + 1];
}

/** Neither a number nor a day that would read as one without a drink. */
function expectNothingSaid() {
  ['Units', 'Sessions', 'Alcohol-free', 'No change', '0'].forEach(text =>
    expect(screen.queryByText(text)).toBeNull(),
  );
  expect(screen.queryByTestId('calendar')).toBeNull();
}

function expectMonth() {
  expect([month('Units'), month('Sessions')]).toEqual(['3', '1']);
  expect(screen.getByTestId('calendar').props.children).toBe('s1');
  expect(screen.queryByTestId('skeleton')).toBeNull();
  expect(screen.queryByText(NO_SESSIONS)).toBeNull();
}

const reconnect = () =>
  act(() => mockOnReconnect.forEach(onReconnect => onReconnect()));

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockAreSuggestionsOn = false;
  mockIsOffline = false;
  mockTranslated.length = 0;
  areFriends = false;
  commonFriends = null;
  isSharing = true;
  noAnswer = undefined;
  noSessionsAnswer = undefined;
  hasSessions = true;
  preferencesAreReady = Promise.resolve();
  sessionsAreReady = Promise.resolve();
  await Onyx.clear();
  mockedWrite.mockImplementation(((
    _command: string,
    _parameters: unknown,
    {optimisticData}: OnyxData,
  ) => Onyx.update(optimisticData)) as unknown as Write);
  mockedRead.mockImplementation((async (
    command: string,
    {userID}: {userID: string},
  ) => {
    // Offline a read is dropped.
    if (mockIsOffline) {
      return undefined;
    }
    if (userID !== ANN) {
      return {jsonCode: 200};
    }
    const canSee = areFriends && isSharing;
    if (command === READ_COMMANDS.OPEN_FRIEND_PREFERENCES) {
      await preferencesAreReady;
      if (noAnswer) {
        return noAnswer.value;
      }
      await mergeUsers({
        [ANN]: {preferences: canSee ? PREFERENCES : null},
      });
    }
    if (command === READ_COMMANDS.OPEN_FRIEND_DRINKING_SESSIONS) {
      await sessionsAreReady;
      if (noSessionsAnswer) {
        return noSessionsAnswer.value;
      }
      // With nothing logged it still sends a list, an empty one.
      const sessions = hasSessions ? {s1: SESSION} : {};
      await Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {
        [ANN]: canSee ? sessions : null,
      });
    }
    if (command === READ_COMMANDS.OPEN_FRIEND_LIST) {
      await mergeUsers({
        [ANN]: {friends: areFriends ? {[ME]: true, bob: true} : commonFriends},
      });
    }
    return {jsonCode: 200};
  }) as Read);
});

describe('a request that waits for an answer', () => {
  const asked = {friend_requests: {[ANN]: 'received'}};

  it('can be answered on the profile', async () => {
    await open(asked);
    expect(screen.getByText('Wants to be friends')).toBeTruthy();
    expect(screen.getByText('Accept')).toBeTruthy();
    expect(screen.getByText('Decline')).toBeTruthy();
    expect(screen.getByText(PRIVATE)).toBeTruthy();
  });

  it('makes it the profile of a friend once accepted', async () => {
    await open(asked);
    press(ACCEPT);
    await settleTurns();
    expect(written()).toEqual([
      [WRITE_COMMANDS.ACCEPT_FRIEND_REQUEST, {fromUserId: ANN}],
    ]);
    // On its way: the buttons are there and take nothing.
    press(ACCEPT);
    press(DECLINE);
    expect(mockedWrite).toHaveBeenCalledTimes(1);

    areFriends = true;
    await answerWrite('successData');
    expectNoAnswer();
    expect(title()).toBe('Friend Overview');
    expect(screen.queryByText(PRIVATE)).toBeNull();
    expect(screen.getByTestId('calendar').props.children).toBe('s1');
    expect(menu()).toContain('Unfriend');
    expect(Navigation.goBack).not.toHaveBeenCalled();
  });

  /** Accepts, and the server agrees. */
  async function becomeFriends() {
    press(ACCEPT);
    await settleTurns();
    mockTranslated.length = 0;
    areFriends = true;
    await answerWrite('successData');
  }

  it('is loading, and never private, until the new friend is read', async () => {
    await open(asked);
    let givePreferences = () => {};
    preferencesAreReady = new Promise(resolve => {
      givePreferences = resolve;
    });
    await becomeFriends();
    expect(title()).toBe('Friend Overview');
    expect(screen.getByTestId('skeleton')).toBeTruthy();
    expect(screen.queryByText(NOT_LOADED)).toBeNull();

    givePreferences();
    await settleTurns();
    expect(screen.queryByTestId('skeleton')).toBeNull();
    expect(screen.getByTestId('calendar').props.children).toBe('s1');
    expect(mockTranslated).not.toContain('profileScreen.privateTitle');
  });

  it.each([
    {name: 'fails', value: undefined},
    {name: 'comes back empty', value: {}},
  ])(
    "couldn't be loaded when the read of the new friend $name",
    async ({value}) => {
      await open(asked);
      noAnswer = {value};
      await becomeFriends();
      expect(screen.getByText(NOT_LOADED)).toBeTruthy();
      expect(screen.queryByText(/offline/)).toBeNull();
      expect(screen.queryByTestId('skeleton')).toBeNull();

      noAnswer = undefined;
      fireEvent.press(screen.getByText(TRY_AGAIN));
      expect(screen.getByTestId('skeleton')).toBeTruthy();
      await settleTurns();
      expect(screen.queryByText(NOT_LOADED)).toBeNull();
      expectMonth();
      expect(mockTranslated).not.toContain('profileScreen.privateTitle');
    },
  );

  it('is private when the new friend shares nothing', async () => {
    isSharing = false;
    await open(asked);
    await becomeFriends();
    expect(title()).toBe('Friend Overview');
    expect(screen.getByText(PRIVATE)).toBeTruthy();
  });

  it("reads the new friend's friends again", async () => {
    await open(asked);
    expect(screen.queryByText('Friends:')).toBeNull();
    await becomeFriends();
    expect(screen.getByText('Friends:')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
  });

  it('counts the friends you share, before and after accepting', async () => {
    commonFriends = {bob: true};
    await open({...asked, friends: {bob: true}});
    expect(screen.getByText('Common friends:')).toBeTruthy();
    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByText('See common friends')).toBeTruthy();

    await becomeFriends();
    expect(screen.getByText('Common friends:')).toBeTruthy();
    expect(screen.getByText('See all friends')).toBeTruthy();
    expect(screen.queryByText('Friends:')).toBeNull();
  });

  it('says nothing about friends that were never read', async () => {
    mockIsOffline = true;
    await open(asked);
    expect(screen.getByText('Wants to be friends')).toBeTruthy();
    expect(screen.queryByText('Friends:')).toBeNull();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('tells that your data is hidden only where it can be shown', async () => {
    await Onyx.set(ONYXKEYS.DATA_VISIBILITY, {hidden_from: {[ANN]: true}});
    await open(asked);
    expect(screen.queryByText(HIDDEN_NOTE)).toBeNull();
    expect(menu()).not.toContain('Show my data to this friend');

    await becomeFriends();
    expect(screen.getByText(HIDDEN_NOTE)).toBeTruthy();
    expect(menu()).toContain('Show my data to this friend');
  });

  it("says nothing until the new friend's sessions are here", async () => {
    await open(asked);
    let giveSessions = () => {};
    sessionsAreReady = new Promise(resolve => {
      giveSessions = resolve;
    });
    await becomeFriends();
    expectNothingSaid();
    expect(screen.getByTestId('skeleton')).toBeTruthy();

    giveSessions();
    await settleTurns();
    expectMonth();
    expect(mockTranslated).not.toContain('homeScreen.stats.noChange');
    expect(mockTranslated).not.toContain('profileScreen.privateTitle');
  });

  it.each([
    {
      name: 'pressed',
      readAgain: () => fireEvent.press(screen.getByText(TRY_AGAIN)),
    },
    {name: 'online again', readAgain: reconnect},
  ])(
    "reads a new friend's sessions again after a failure, once $name",
    async ({readAgain}) => {
      await open(asked);
      noSessionsAnswer = {value: undefined};
      await becomeFriends();
      expect(screen.getByText(NO_SESSIONS)).toBeTruthy();
      expect(screen.queryByTestId('skeleton')).toBeNull();
      expectNothingSaid();

      readAgain();
      expect(screen.getByTestId('skeleton')).toBeTruthy();
      expect(screen.queryByText(NO_SESSIONS)).toBeNull();
      await settleTurns();
      expect(screen.getByText(NO_SESSIONS)).toBeTruthy();

      noSessionsAnswer = undefined;
      readAgain();
      await settleTurns();
      expectMonth();
    },
  );

  it('leaves the profile without the buttons once declined', async () => {
    await open(asked);
    press(DECLINE);
    await settleTurns();
    expect(written()).toEqual([
      [WRITE_COMMANDS.DELETE_FRIEND_REQUEST, {otherUserId: ANN}],
    ]);
    expectNoAnswer();

    await answerWrite('successData');
    expectNoAnswer();
    expect(title()).toBe('Profile');
    expect(screen.getByText(PRIVATE)).toBeTruthy();
    expect(Navigation.goBack).not.toHaveBeenCalled();
  });

  it.each([
    {label: ACCEPT, message: /Could not accept the friend request/},
    {label: DECLINE, message: /Could not remove the friend request/},
  ])('can be answered again after "$label" fails', async ({label, message}) => {
    const clock = jest.spyOn(performance, 'now').mockReturnValue(1000);
    try {
      await open(asked);
      press(label);
      await settleTurns();
      await answerWrite('failureData');
      expect(screen.getByText(message)).toBeTruthy();
      expect(screen.getByLabelText(ACCEPT)).toBeTruthy();
      expect(screen.getByLabelText(DECLINE)).toBeTruthy();

      // Like in the lists, not at once: the buttons may only just be back.
      clock.mockReturnValue(1300);
      press(label);
      expect(mockedWrite).toHaveBeenCalledTimes(1);
      clock.mockReturnValue(1400);
      press(label);
      expect(mockedWrite).toHaveBeenCalledTimes(2);
    } finally {
      clock.mockRestore();
    }
  });

  it('can be answered offline', async () => {
    mockIsOffline = true;
    await open(asked);
    expect(screen.queryByText(NOT_LOADED)).toBeNull();
    press(DECLINE);
    await settleTurns();
    expect(mockedWrite).toHaveBeenCalledTimes(1);
    // Still there, and waiting for the connection.
    press(ACCEPT);
    press(DECLINE);
    expect(mockedWrite).toHaveBeenCalledTimes(1);
  });

  it('takes no press right after it comes', async () => {
    const clock = jest.spyOn(performance, 'now').mockReturnValue(1000);
    try {
      await open({});
      expectNoAnswer();
      await act(() => mergeUsers({[ME]: asked}));
      await settleTurns();
      clock.mockReturnValue(1300);
      press(DECLINE);
      expect(mockedWrite).not.toHaveBeenCalled();
      clock.mockReturnValue(1400);
      press(DECLINE);
      expect(mockedWrite).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
    }
  });

  it('is gone when it is answered somewhere else', async () => {
    await open(asked);
    await act(() => mergeUsers({[ME]: {friend_requests: {[ANN]: null}}}));
    await settleTurns();
    expectNoAnswer();
  });
});

describe("a friend's month", () => {
  const friends = {friends: {[ANN]: true}};

  beforeEach(() => {
    areFriends = true;
  });

  it('shows what they logged', async () => {
    await open(friends);
    expectMonth();
  });

  it('shows zeros for a friend who has logged nothing', async () => {
    hasSessions = false;
    await open(friends);
    expect([month('Units'), month('Sessions')]).toEqual(['0', '0']);
    expect(screen.getByTestId('calendar')).toBeTruthy();
  });

  it("isn't made up when the sessions can't be read", async () => {
    noSessionsAnswer = {value: undefined};
    await open(friends);
    expect(screen.getByText(NO_SESSIONS)).toBeTruthy();
    expectNothingSaid();
    expect(menu()).toContain('Unfriend');
  });

  it("isn't made up offline, where there's nothing to press", async () => {
    mockIsOffline = true;
    await open(friends, {preferences: PREFERENCES});
    expect(screen.getByText(NO_SESSIONS)).toBeTruthy();
    expect(screen.queryByText(TRY_AGAIN)).toBeNull();
    expectNothingSaid();
  });

  it('stays up while it is read again', async () => {
    await open(friends);
    noSessionsAnswer = {value: undefined};
    reconnect();
    expectMonth();
    await settleTurns();
    expectMonth();
  });

  it('is private when the server keeps the sessions back', async () => {
    isSharing = false;
    noAnswer = {value: undefined};
    await open(friends, {preferences: PREFERENCES});
    expect(screen.getByText(PRIVATE)).toBeTruthy();
    expectNothingSaid();
  });

  it('says the profile is missing because of the connection only offline', async () => {
    mockIsOffline = true;
    await open(friends);
    expect(screen.getByText(NOT_LOADED)).toBeTruthy();
    expect(screen.getByText(/while offline/)).toBeTruthy();
    expect(screen.queryByText(TRY_AGAIN)).toBeNull();
  });
});

describe('what the profile offers', () => {
  const FOR_EVERYBODY = ['Block user', 'Report'];

  it.each([
    {
      name: 'somebody who asked you',
      me: {friend_requests: {[ANN]: 'received'}},
    },
    {name: 'somebody you asked', me: {friend_requests: {[ANN]: 'sent'}}},
    {name: 'a stranger', me: {friends: {bob: true}}},
  ])('has no Unfriend and no Hide for $name', async ({me}) => {
    await open(me);
    expect(menu()).toEqual(['Manage', ...FOR_EVERYBODY]);
    expect(title()).toBe('Profile');
  });

  it.each([
    {name: 'somebody you asked', me: {friend_requests: {[ANN]: 'sent'}}},
    {name: 'a stranger', me: {}},
  ])('has nothing to answer for $name', async ({me}) => {
    await open(me);
    expectNoAnswer();
    expect(screen.queryByText('Wants to be friends')).toBeNull();
    expect(screen.getByText(PRIVATE)).toBeTruthy();
  });

  it('has everything for a friend', async () => {
    areFriends = true;
    await open({friends: {[ANN]: true}});
    expect(menu()).toEqual([
      'Manage Friend',
      'Hide my data from this friend',
      'Unfriend',
      ...FOR_EVERYBODY,
    ]);
    expect(title()).toBe('Friend Overview');
    expectNoAnswer();
  });

  it('reads the profile of a friend once', async () => {
    areFriends = true;
    const {rerender} = await open({friends: {[ANN]: true}});
    await rerender();
    const reads = mockedRead.mock.calls.filter(
      ([command]) => command === READ_COMMANDS.OPEN_FRIEND_PREFERENCES,
    );
    expect(reads).toHaveLength(1);
  });
});

// A card of friend suggestions leads here (docs/friend-suggestions.md, 5).
describe('"Add friend" on a stranger’s profile', () => {
  const ADD = 'Add friend, Ann';
  const SENT = 'Request sent';
  const isOffered = () => !!screen.queryByLabelText(ADD);

  beforeEach(() => {
    mockAreSuggestionsOn = true;
  });

  it('sends the request and says so', async () => {
    await open({});
    press(ADD);
    await settleTurns();
    expect(written()).toEqual([
      [WRITE_COMMANDS.SEND_FRIEND_REQUEST, {toUserId: ANN}],
    ]);
    expect(isOffered()).toBe(false);
    expect(screen.getByText(SENT)).toBeTruthy();

    await answerWrite('successData');
    expect(screen.getByText(SENT)).toBeTruthy();
  });

  it('is there again, with the reason, after a refusal', async () => {
    await open({});
    press(ADD);
    await settleTurns();
    await answerWrite('failureData');
    expect(screen.getByTestId('error')).toBeTruthy();
    expect(screen.queryByText(SENT)).toBeNull();

    press(ADD);
    await settleTurns();
    expect(written()).toHaveLength(2);
    expect(screen.queryByTestId('error')).toBeNull();
    expect(screen.getByText(SENT)).toBeTruthy();
  });

  it('says that a request is on its way already', async () => {
    await open({friend_requests: {[ANN]: 'sent'}});
    expect(isOffered()).toBe(false);
    expect(screen.getByText(SENT)).toBeTruthy();
  });

  it.each([
    ['a friend', {friends: {[ANN]: true}}],
    ['somebody blocked', {blocked: {[ANN]: true}}],
    ['somebody who asked first', {friend_requests: {[ANN]: 'received'}}],
  ])('isn’t for %s', async (_who, me) => {
    areFriends = 'friends' in me;
    await open(me);
    expect(isOffered()).toBe(false);
    expect(screen.queryByText(SENT)).toBeNull();
  });

  // It would come up where Decline was, and a second tap would ask somebody who
  // was only just declined.
  it('stays away for the visit in which a request was declined', async () => {
    const {unmount} = await open({friend_requests: {[ANN]: 'received'}});
    press(DECLINE);
    await settleTurns();
    await answerWrite('successData');
    expectNoAnswer();
    expect(isOffered()).toBe(false);

    unmount();
    await open({});
    expect(isOffered()).toBe(true);
  });

  it('stays away for the one who asked, and for nobody else', async () => {
    const {show} = await open({friend_requests: {[ANN]: 'received'}});
    await act(() =>
      mergeUsers({bob: {profile: {display_name: 'Bob', photo_url: ''}}}),
    );
    press(DECLINE);
    await settleTurns();
    await answerWrite('successData');

    await show('bob');
    expect(screen.queryByLabelText('Add friend, Bob')).toBeTruthy();
    await show(ANN);
    expect(isOffered()).toBe(false);
  });

  it('isn’t there with the feature off', async () => {
    mockAreSuggestionsOn = false;
    await open({friend_requests: {[ANN]: 'sent'}});
    expect(isOffered()).toBe(false);
    expect(screen.queryByText(SENT)).toBeNull();
  });
});
