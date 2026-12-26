/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/prefer-actions-set-data -- the test stands in for the server and for storage, it is not a view */

/**
 * "People you may know" as Home has it without the feed: what a card says and
 * does, and the menu (docs/friend-suggestions.md, 5 and 6). On the real store
 * and with the real actions, with only the server made up.
 */
import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react-native';
import React from 'react';
import type {ReactNode} from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxUpdate} from 'react-native-onyx';
import FriendSuggestionsSection from '@components/FriendSuggestions/FriendSuggestionsSection';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import Navigation from '@libs/Navigation/Navigation';
import * as Friends from '@userActions/Friends';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  FriendSuggestion,
  FriendSuggestions,
  Locale,
} from '@src/types/onyx';

const ME = 'me';

let mockLocale: Locale = 'en';
let mockHasMouse = false;

type MockProps = {
  children?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
};
type MockElements = {Pressable: React.ElementType; Text: React.ElementType};

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  useReducedMotion: () => true,
}));
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => true,
  createNavigationContainerRef: () => ({}),
}));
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
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: () => {},
}));
const mockMissing = jest.fn<void, [string[]]>();
jest.mock('@hooks/useMissingProfiles', () => ({
  __esModule: true,
  default: (userIDs: string[]) => mockMissing(userIDs),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (...args: unknown[]) =>
      jest
        .requireActual<{
          translate: (...all: unknown[]) => string;
        }>('@libs/Localize')
        .translate(mockLocale, ...args),
  }),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 393, windowHeight: 852}),
}));
jest.mock('@libs/DeviceCapabilities', () => ({
  hasHoverSupport: () => mockHasMouse,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@libs/Notification/PushNotification', () => ({
  __esModule: true,
  default: {requestPromptIfNeeded: jest.fn()},
}));
jest.mock('@libs/API', () => ({
  __esModule: true,
  makeRequestWithSideEffects: jest.fn(),
  write: jest.fn(),
}));
// The card tells of a refusal itself, so the red line has nothing to say here.
jest.mock('@components/ErrorMessageRow', () => ({
  __esModule: true,
  default: () => null,
}));
const mockScrollTo = jest.fn<void, [{x: number; animated: boolean}]>();
jest.mock('@components/ScrollView', () => {
  const {useImperativeHandle} = jest.requireActual<{
    useImperativeHandle: (ref: unknown, create: () => unknown) => void;
  }>('react');
  const {ScrollView} = jest.requireActual<{ScrollView: React.ElementType}>(
    'react-native',
  );
  function Strip({ref, ...props}: {ref?: unknown}) {
    useImperativeHandle(ref, () => ({scrollTo: mockScrollTo}));
    // eslint-disable-next-line react/jsx-props-no-spreading
    return <ScrollView {...props} />;
  }
  return {__esModule: true, default: Strip};
});
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<MockElements>('react-native');
  function PlainPressable({
    children,
    accessibilityLabel,
    onPress,
    disabled,
    testID,
  }: MockProps) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        disabled={disabled}
        onPress={onPress}
        testID={testID}>
        {children}
      </Pressable>
    );
  }
  return {
    __esModule: true,
    PressableWithFeedback: PlainPressable,
    PressableWithoutFeedback: PlainPressable,
  };
});
jest.mock('@components/Button', () => {
  const {Pressable, Text} = jest.requireActual<MockElements>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      accessibilityLabel,
      testID,
    }: MockProps & {text: string}) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? text}
        onPress={onPress}
        testID={testID}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@components/PopoverMenu', () => {
  const {Text} = jest.requireActual<MockElements>('react-native');
  type Menu = {
    isVisible: boolean;
    menuItems: Array<{text: string; onSelected: () => void}>;
    onItemSelected: () => void;
  };
  return {
    __esModule: true,
    default: ({isVisible, menuItems, onItemSelected}: Menu) =>
      isVisible
        ? menuItems.map(({text, onSelected}) => (
            <Text
              key={text}
              onPress={() => {
                onItemSelected();
                onSelected();
              }}>
              {text}
            </Text>
          ))
        : null,
  };
});

type OnyxData = Record<
  'optimisticData' | 'successData' | 'failureData',
  OnyxUpdate[]
>;
const mockedWrite = jest.mocked(API.write);
const mockedRead = jest.mocked(API.makeRequestWithSideEffects);
const written = () =>
  mockedWrite.mock.calls.map(([command, parameters]) => [command, parameters]);

const settle = () =>
  act(async () => {
    await new Promise<void>(resolve => {
      setTimeout(resolve, 20);
    });
  });

/** Past the moment in which a tap after the cards moved isn't taken. */
let clock = 0;
const waitForSteadyCards = () => {
  clock += 1000;
};

const item = (
  rank: number,
  mutualFriendIDs: string[],
  mutualFriendCount = mutualFriendIDs.length,
): FriendSuggestion => ({
  rank,
  mutual_friend_count: mutualFriendCount,
  mutual_friend_ids: mutualFriendIDs,
});

const ITEMS = {
  cat: item(0, ['ann', 'bob', 'joe'], 5),
  dan: item(1, ['ann']),
  eve: item(2, ['bob', 'ann']),
};

async function open(
  suggestions: Partial<FriendSuggestions> = {},
  isAllowed = true,
) {
  const names = {ann: 'Ann', bob: 'Bob', joe: 'Joe'};
  const strangers = {cat: 'Cat', dan: 'Dan', eve: 'Eve'};
  await Onyx.multiSet({
    [ONYXKEYS.USER_DATA_LIST]: {
      [ME]: {
        profile: {display_name: 'Me', photo_url: ''},
        friends: {ann: true, bob: true, joe: true},
      },
      ...Object.fromEntries(
        Object.entries({...names, ...strangers}).map(([userID, name]) => [
          userID,
          {profile: {display_name: name, photo_url: ''}},
        ]),
      ),
    },
    [ONYXKEYS.FRIEND_SUGGESTIONS]: {
      items: ITEMS,
      fetched_at: Date.now(),
      ...suggestions,
    },
  });
  const view = render(
    <FriendSuggestionsSection userID={ME} isAllowed={isAllowed} />,
  );
  await settle();
  waitForSteadyCards();
  return {
    /** Home has a place for the row, or none, from now on. */
    setIsAllowed: async (next: boolean) => {
      view.rerender(<FriendSuggestionsSection userID={ME} isAllowed={next} />);
      await settle();
    },
  };
}

const card = (userID: string) =>
  within(screen.getByTestId(`friend-suggestion-${userID}`));
const getCards = () =>
  screen
    .queryAllByTestId(/^friend-suggestion-(cat|dan|eve)$/)
    .map(({props}) => String(props.testID).replace('friend-suggestion-', ''));
const pressLabel = async (label: string) => {
  fireEvent.press(screen.getByLabelText(label));
  await settle();
};
const answerWrite = async (outcome: 'successData' | 'failureData') => {
  const data = mockedWrite.mock.calls.at(-1)?.[2] as unknown as OnyxData;
  await act(() => Onyx.update(data[outcome]));
  await settle();
};
const read = (key: string) =>
  new Promise<unknown>(resolve => {
    const connection = Onyx.connectWithoutView({
      key: key as typeof ONYXKEYS.FRIENDS_METADATA,
      callback: value => {
        Onyx.disconnect(connection);
        resolve(value);
      },
    });
  });

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockLocale = 'en';
  mockHasMouse = false;
  jest.spyOn(performance, 'now').mockImplementation(() => clock);
  mockedWrite.mockImplementation(((
    _command: string,
    _parameters: unknown,
    {optimisticData}: OnyxData,
  ) => Onyx.update(optimisticData)) as unknown as typeof API.write);
  await Onyx.clear();
  await settle();
});
afterEach(() => jest.restoreAllMocks());

describe('a card', () => {
  it('says who and why, best guess first', async () => {
    await open();
    expect(screen.getByRole('header')).toHaveTextContent('People you may know');
    expect(getCards()).toEqual(['cat', 'dan', 'eve']);

    expect(card('cat').getByText('Cat')).toBeTruthy();
    expect(card('cat').getByText('5 friends in common')).toBeTruthy();
    expect(card('cat').getByText('Ann, Bob, Joe')).toBeTruthy();
    expect(card('dan').getByText('1 friend in common')).toBeTruthy();
    expect(card('dan').getByText('Ann')).toBeTruthy();
    expect(mockedRead).not.toHaveBeenCalled();
  });

  it.each([
    [1, '1 společný přítel'],
    [3, '3 společní přátelé'],
    [5, '5 společných přátel'],
  ])('counts %d in Czech', async (count, text) => {
    mockLocale = CONST.LOCALES.CS_CZ;
    await open({items: {cat: item(0, ['ann'], count)}});
    expect(screen.getByRole('header')).toHaveTextContent('Koho možná znáte');
    expect(card('cat').getByText(text)).toBeTruthy();
    expect(card('cat').getByText('Přidat')).toBeTruthy();
  });

  it('is one sentence and two buttons to a screen reader', async () => {
    await open();
    expect(
      card('cat')
        .getAllByRole('button')
        .map(({props}) => props.accessibilityLabel as string),
    ).toEqual([
      'Cat, 5 friends in common: Ann, Bob, Joe',
      'Add friend, Cat',
      "Don't suggest Cat",
    ]);
  });

  it('gets the names of shared friends that aren’t here yet', async () => {
    await open({items: {cat: item(0, ['ann', 'bob'])}});
    expect(mockMissing).toHaveBeenLastCalledWith(['ann', 'bob']);
  });

  it('opens the profile', async () => {
    await open();
    await pressLabel('Cat, 5 friends in common: Ann, Bob, Joe');
    expect(Navigation.navigate).toHaveBeenCalledWith('profile/cat');
  });
});

describe('asking somebody', () => {
  it('sends the request, says so and moves nothing', async () => {
    await open();
    await pressLabel('Add friend, Dan');

    expect(written()).toEqual([
      [WRITE_COMMANDS.SEND_FRIEND_REQUEST, {toUserId: 'dan'}],
    ]);
    expect(getCards()).toEqual(['cat', 'dan', 'eve']);
    expect(card('dan').getByText('Request sent')).toBeTruthy();
    expect(screen.queryByLabelText('Add friend, Dan')).toBeNull();

    await answerWrite('successData');
    expect(card('dan').getByText('Request sent')).toBeTruthy();
  });

  it('says so in that card when it was refused, and tries again', async () => {
    await open();
    await pressLabel('Add friend, Dan');
    await answerWrite('failureData');

    const refused = "Couldn't send the request. Try again.";
    expect(card('dan').getByText(refused)).toBeTruthy();
    expect(card('dan').queryByText('Request sent')).toBeNull();
    expect(screen.getByLabelText(`Dan, ${refused}`)).toBeTruthy();
    expect(screen.getAllByText(refused)).toHaveLength(1);
    expect(getCards()).toEqual(['cat', 'dan', 'eve']);

    await pressLabel('Add friend, Dan');
    expect(written()).toHaveLength(2);
    expect(card('dan').getByText('Request sent')).toBeTruthy();
    expect(card('dan').queryByText(refused)).toBeNull();
  });
});

// The error of a cancelled request is in the same place. That one was sent.
describe('a request that couldn’t be cancelled', () => {
  const refuseToCancel = async () => {
    await open();
    await pressLabel('Add friend, Dan');
    await answerWrite('successData');
    act(() => Friends.deleteFriendRequest('dan'));
    await answerWrite('failureData');
  };

  it('is still a request sent', async () => {
    await refuseToCancel();
    expect(await read(ONYXKEYS.FRIENDS_METADATA)).toMatchObject({
      dan: {pendingAction: 'delete', errors: expect.anything() as unknown},
    });
    expect(card('dan').getByText('Request sent')).toBeTruthy();
    expect(screen.queryByLabelText('Add friend, Dan')).toBeNull();
  });

  it('isn’t taken back with the card', async () => {
    await refuseToCancel();
    waitForSteadyCards();
    await pressLabel("Don't suggest Dan");
    expect(getCards()).toEqual(['cat', 'eve']);
    expect(await read(ONYXKEYS.USER_DATA_LIST)).toMatchObject({
      [ME]: {friend_requests: {dan: 'sent'}},
    });
  });
});

describe('dismissing somebody', () => {
  it('takes the card away, and the next tap isn’t its neighbour’s', async () => {
    await open();
    await pressLabel("Don't suggest Cat");
    expect(written()).toEqual([
      [WRITE_COMMANDS.DISMISS_FRIEND_SUGGESTION, {userId: 'cat'}],
    ]);
    expect(getCards()).toEqual(['dan', 'eve']);

    await pressLabel("Don't suggest Dan");
    expect(getCards()).toEqual(['dan', 'eve']);
    waitForSteadyCards();
    await pressLabel("Don't suggest Dan");
    expect(getCards()).toEqual(['eve']);
  });

  it('takes a refused request along', async () => {
    await open();
    await pressLabel('Add friend, Dan');
    await answerWrite('failureData');
    await pressLabel("Don't suggest Dan");

    expect(getCards()).toEqual(['cat', 'eve']);
    expect(await read(ONYXKEYS.FRIENDS_METADATA)).toEqual({});
    const users = (await read(ONYXKEYS.USER_DATA_LIST)) as Record<
      string,
      {friend_requests?: Record<string, string>}
    >;
    expect(users[ME].friend_requests?.dan).toBeUndefined();
  });

  it('leaves nothing behind after the last one', async () => {
    await open({items: {cat: item(0, ['ann'])}});
    await pressLabel("Don't suggest Cat");
    expect(screen.toJSON()).toBeNull();
  });
});

describe('the end of the row and its menu', () => {
  it('leads to the friend search', async () => {
    await open();
    expect(screen.getByText('Looking for someone else?')).toBeTruthy();
    await pressLabel('Find friends');
    expect(Navigation.navigate).toHaveBeenCalledWith(
      'social/add-friends?tab=search',
    );
  });

  it('hides the row for 30 days', async () => {
    await open();
    await pressLabel('Suggestion options');
    fireEvent.press(screen.getByText('Hide for 30 days'));
    await settle();
    expect(written()).toEqual([[WRITE_COMMANDS.SNOOZE_FRIEND_SUGGESTIONS, {}]]);
    expect(screen.toJSON()).toBeNull();
  });

  it('leads to the switches', async () => {
    await open();
    await pressLabel('Suggestion options');
    fireEvent.press(screen.getByText('Suggestion settings'));
    expect(Navigation.navigate).toHaveBeenCalledWith('settings/privacy');
  });
});

describe('a use, which keeps the row from resting', () => {
  const PACING = ONYXKEYS.FRIEND_SUGGESTIONS_PACING;

  // Here nobody knows what's in view, so no day counts and the row never rests.
  it('is none of it to be drawn, and that isn’t counted either', async () => {
    await open();
    expect(getCards()).toHaveLength(3);
    expect(await read(PACING)).toBeUndefined();
  });

  it.each([
    ['a tap on a card', 'Dan, 1 friend in common: Ann'],
    ['a request', 'Add friend, Dan'],
    ['a dismissal', "Don't suggest Dan"],
    ['the last card', 'Find friends'],
  ])('is %s', async (_what, label) => {
    await open();
    await pressLabel(label);
    expect(await read(PACING)).toMatchObject({untouched_days: 0});
  });

  it.each(['Hide for 30 days', 'Suggestion settings'])(
    'is "%s" in the menu',
    async choice => {
      await open();
      await pressLabel('Suggestion options');
      expect(await read(PACING)).toBeUndefined();
      fireEvent.press(screen.getByText(choice));
      await settle();
      expect(await read(PACING)).toMatchObject({untouched_days: 0});
    },
  );

  it('is a swipe', async () => {
    await open();
    fireEvent.scroll(screen.getByTestId('friend-suggestions-scroll'), {
      nativeEvent: {
        contentOffset: {x: 160, y: 0},
        contentSize: {width: 672, height: 200},
        layoutMeasurement: {width: 393, height: 200},
      },
    });
    await settle();
    expect(await read(PACING)).toMatchObject({untouched_days: 0});
  });
});

describe('the arrows', () => {
  const layOut = (visible: number, content: number) => {
    const strip = screen.getByTestId('friend-suggestions-scroll');
    fireEvent(strip, 'layout', {nativeEvent: {layout: {width: visible}}});
    fireEvent(strip, 'contentSizeChange', content, 200);
  };
  const scrollTo = (x: number) =>
    fireEvent.scroll(screen.getByTestId('friend-suggestions-scroll'), {
      nativeEvent: {
        contentOffset: {x, y: 0},
        contentSize: {width: 672, height: 200},
        layoutMeasurement: {width: 393, height: 200},
      },
    });
  const isDisabled = (testID: string) =>
    !!(
      screen.getByTestId(testID).props as {
        accessibilityState?: {disabled?: boolean};
      }
    ).accessibilityState?.disabled;

  it('are for a mouse only', async () => {
    await open();
    layOut(393, 672);
    expect(screen.queryByTestId('friend-suggestions-next')).toBeNull();
  });

  it('are there when not everybody fits, and stop at the ends', async () => {
    mockHasMouse = true;
    await open();
    layOut(800, 672);
    expect(screen.queryByTestId('friend-suggestions-next')).toBeNull();

    layOut(393, 672);
    expect(isDisabled('friend-suggestions-previous')).toBe(true);
    expect(isDisabled('friend-suggestions-next')).toBe(false);
    scrollTo(279);
    expect(isDisabled('friend-suggestions-previous')).toBe(false);
    expect(isDisabled('friend-suggestions-next')).toBe(true);
  });

  it('go two cards on, from the nearest edge', async () => {
    mockHasMouse = true;
    await open();
    layOut(393, 1144);
    scrollTo(130);
    await pressLabel('Show more people');
    expect(mockScrollTo).toHaveBeenLastCalledWith({x: 480, animated: false});
  });

  // An answer with more people doesn't scroll anything.
  it('know when there’s more than before', async () => {
    mockHasMouse = true;
    await open();
    layOut(393, 672);
    scrollTo(279);
    layOut(393, 1144);
    expect(isDisabled('friend-suggestions-next')).toBe(false);
  });
});

// Like in the feed, where the list unmounts what scrolls away.
it('is where it was scrolled to when it comes back', async () => {
  const {setIsAllowed} = await open();
  fireEvent.scroll(screen.getByTestId('friend-suggestions-scroll'), {
    nativeEvent: {contentOffset: {x: 160, y: 0}},
  });
  await settle();
  expect(mockScrollTo).not.toHaveBeenCalled();
  await setIsAllowed(false);
  expect(getCards()).toEqual([]);
  await setIsAllowed(true);
  expect(mockScrollTo.mock.calls).toEqual([[{x: 160, animated: false}]]);
});

it('draws and asks nothing where Home has no place for it', async () => {
  await open({fetched_at: 0}, false);
  expect(screen.toJSON()).toBeNull();
  expect(mockedRead).not.toHaveBeenCalled();
  expect(await read(ONYXKEYS.FRIEND_SUGGESTIONS_PACING)).toBeUndefined();
});
