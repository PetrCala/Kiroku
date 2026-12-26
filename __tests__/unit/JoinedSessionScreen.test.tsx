/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The page behind a joint card (docs/joined-sessions.md, 8.2): whose sessions it
 * lists, what's under them, and what it says when there are none to show. The
 * cards themselves are in `SessionFeedCard.test`, and what the device holds of
 * them in the tests of `useJoinedEntries`.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import type {SessionFeedCardProps} from '@components/SessionFeed/SessionFeedCard';
import type {JoinedEntriesState} from '@hooks/useJoinedEntries';
import Navigation from '@libs/Navigation/Navigation';
import type {SessionFeedItem} from '@libs/SessionFeed';
import JoinedSessionScreen from '@screens/JoinedSession/JoinedSessionScreen';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import {
  leaveJoinedSession,
  openJoinedEntries,
} from '@userActions/JoinedSession';
import type {JoinedSessionResult} from '@userActions/JoinedSession';
import type {DrinkingSession} from '@src/types/onyx';

jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: {names?: string[]; people?: string}) =>
      ({
        'sessionMenu.dayFormat': 'MMM d',
        'homeScreen.feed.joined.people': params?.names?.join(' and '),
        'joinedSessionPage.alsoThere': `Also there: ${params?.people}`,
      })[key] ?? key,
    preferredLocale: 'en',
  }),
}));
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useJoinedEntries', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useNetwork', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => ({}),
}));
let mockIsStillInFront = true;
jest.mock('@hooks/useIsStillInFront', () => ({
  __esModule: true,
  default: () => () => mockIsStillInFront,
}));
let mockIsFocused = true;
jest.mock('@react-navigation/native', () => {
  const {useEffect} = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
  }>('react');
  return {
    __esModule: true,
    useIsFocused: () => mockIsFocused,
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
// The list's contract without its windowing.
jest.mock('@shopify/flash-list', () => {
  const {ScrollView} = jest.requireActual<{
    ScrollView: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    FlashList: ({
      data,
      renderItem,
      keyExtractor,
      ListFooterComponent,
      onRefresh,
      testID,
    }: {
      data: unknown[];
      renderItem: (info: {item: unknown}) => React.ReactNode;
      keyExtractor: (item: unknown) => string;
      ListFooterComponent: React.ReactNode;
      onRefresh: unknown;
      testID: string;
    }) => (
      <ScrollView testID={testID} onRefresh={onRefresh}>
        {data.map(item => (
          <ScrollView key={keyExtractor(item)}>{renderItem({item})}</ScrollView>
        ))}
        {ListFooterComponent}
      </ScrollView>
    ),
  };
});
const mockCard = jest.fn<void, [SessionFeedCardProps]>();
jest.mock('@components/SessionFeed/SessionFeedCard', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: (props: SessionFeedCardProps) => {
      mockCard(props);
      return <View testID={`card-${props.item.sessionId}`} />;
    },
  };
});
jest.mock('@components/SessionFeed/SessionFeedMenu', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionFeed/SessionFeedSkeleton', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({testID}: {testID: string}) => <View testID={testID} />,
  };
});
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/HeaderWithBackButton', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      title,
      onBackButtonPress,
    }: {
      title: string;
      onBackButtonPress: () => void;
    }) => (
      <Text testID="title" onPress={onBackButtonPress}>
        {title}
      </Text>
    ),
  };
});
jest.mock('@components/Button', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      testID,
    }: {
      text: string;
      onPress: () => void;
      testID: string;
    }) => (
      <Text testID={testID} onPress={onPress}>
        {text}
      </Text>
    ),
  };
});
jest.mock('@components/ConfirmModal', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  const {useEffect, useRef} = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
    useRef: <T>(value: T) => {current: T};
  }>('react');
  return {
    __esModule: true,
    default: function ConfirmModal({
      isVisible,
      onConfirm,
      onModalHide,
    }: {
      isVisible: boolean;
      onConfirm: () => void;
      onModalHide?: () => void;
    }) {
      // Gone at once, with no animation.
      const wasVisible = useRef(false);
      useEffect(() => {
        if (wasVisible.current && !isVisible) {
          onModalHide?.();
        }
        wasVisible.current = isVisible;
      }, [isVisible, onModalHide]);
      return isVisible ? (
        <Text testID="confirm-yes" onPress={onConfirm} />
      ) : null;
    },
  };
});
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: () => <View testID="not-found" />};
});
jest.mock('@userActions/JoinedSession', () => ({
  __esModule: true,
  leaveJoinedSession: jest.fn(),
  openJoinedEntries: jest.fn(),
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn()},
}));

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/dark',
);
const mockOf = (path: string) =>
  jest.requireMock<{default: jest.Mock}>(path).default;

const NOW = Date.UTC(2026, 11, 26, 12);

const part = (
  who: string,
  session: Partial<DrinkingSession> = {},
): SessionFeedItem => ({
  ownerID: who,
  sessionId: `${who}-session`,
  isOwn: who === 'me',
  joinedID: 'j1',
  session: {
    start_time: Date.UTC(2026, 11, 25, 19),
    timezone: 'Europe/Prague',
    ...session,
  },
});

const NOTHING: JoinedEntriesState = {
  parts: [],
  others: [],
  ownSessionId: undefined,
  hasLoaded: false,
};
const TOGETHER: JoinedEntriesState = {
  parts: [part('me'), part('kuba'), part('jana')],
  others: [],
  ownSessionId: 'me-session',
  hasLoaded: true,
};
const stranger = (userID: string, name: string) => ({
  userID,
  profile: {display_name: name, photo_url: ''},
});

const setEntries = (entries: Partial<JoinedEntriesState>) =>
  mockOf('@hooks/useJoinedEntries').mockReturnValue({...NOTHING, ...entries});
const setOffline = (isOffline: boolean) =>
  mockOf('@hooks/useNetwork').mockReturnValue({isOffline});
const setRead = (kind: string) =>
  jest
    .mocked(openJoinedEntries)
    .mockResolvedValue({kind} as JoinedSessionResult);

type ScreenProps = React.ComponentProps<typeof JoinedSessionScreen>;
const page = (
  <JoinedSessionScreen
    route={{params: {joinedId: 'j1'}} as unknown as ScreenProps['route']}
    navigation={{} as ScreenProps['navigation']}
  />
);
/** Open the page and wait for what it reads. */
async function open() {
  const result = render(page);
  await act(async () => {});
  return result;
}

const getCards = () =>
  screen
    .getAllByTestId(/^card-/)
    .map(card => (card.props.testID as string).replace('card-', ''));

beforeEach(() => {
  jest.clearAllMocks();
  mockIsFocused = true;
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  mockOf('@hooks/useThemeStyles').mockReturnValue(createStyles(theme));
  mockOf('@hooks/useJoinedSessionsEnabled').mockReturnValue(true);
  jest.mocked(leaveJoinedSession).mockResolvedValue({kind: 'ok'});
  mockIsStillInFront = true;
  setEntries(TOGETHER);
  setOffline(false);
  setRead('ok');
});
afterEach(() => jest.restoreAllMocks());

describe('everybody there', () => {
  it("lists each one's ordinary card in the order it was given, under the day", async () => {
    await open();
    expect(getCards()).toEqual(['me-session', 'kuba-session', 'jana-session']);
    expect(screen.getByTestId('joined-page-part-kuba')).toBeTruthy();
    expect(screen.getByTestId('title')).toHaveTextContent('Dec 25');
    expect(openJoinedEntries).toHaveBeenCalledTimes(1);
    expect(openJoinedEntries).toHaveBeenCalledWith('j1');
  });

  it("opens each one's own page, and the live screen for yours while it runs", async () => {
    await open();
    const openPart = mockCard.mock.lastCall?.[0].onOpen;
    openPart?.(part('kuba'));
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      'drinking-session/kuba-session/summary?ownerID=kuba',
    );
    openPart?.(part('me'));
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      'drinking-session/me-session/summary',
    );
    openPart?.(part('me', {ongoing: true}));
    expect(Navigation.navigate).toHaveBeenLastCalledWith(
      'drinking-session/me-session/live',
    );
  });

  it('has "..." on every card but the one of yours that still runs', async () => {
    setEntries({
      ...TOGETHER,
      parts: [part('me', {ongoing: true}), part('kuba', {ongoing: true})],
    });
    await open();
    const menus = Object.fromEntries(
      mockCard.mock.calls.map(([{item, onOpenMenu}]) => [
        item.ownerID,
        !!onOpenMenu,
      ]),
    );
    expect(menus).toEqual({me: false, kuba: true});
  });

  it('reads them again on a pull and on coming back to it', async () => {
    const {rerender} = await open();
    await act(async () => {
      fireEvent(screen.getByTestId('joined-page'), 'refresh');
    });
    expect(openJoinedEntries).toHaveBeenCalledTimes(2);

    mockIsFocused = false;
    rerender(React.cloneElement(page));
    mockIsFocused = true;
    rerender(React.cloneElement(page));
    await act(async () => {});
    expect(openJoinedEntries).toHaveBeenCalledTimes(3);
  });
});

describe('under the cards', () => {
  it('names who else was there, by name, for somebody who was in it', async () => {
    setEntries({
      ...TOGETHER,
      others: [stranger('u1', 'Terka'), stranger('u2', 'Adam')],
    });
    await open();
    expect(screen.getByTestId('joined-page-others')).toHaveTextContent(
      'Also there: Adam and Terka',
    );
  });

  it('has neither that nor a way out for somebody who was not', async () => {
    setEntries({
      parts: [part('kuba'), part('jana')],
      others: [stranger('u1', 'Terka')],
      hasLoaded: true,
    });
    await open();
    expect(screen.queryByTestId('joined-page-others')).toBeNull();
    expect(screen.queryByTestId('joined-leave')).toBeNull();
  });

  it('asks once before you leave, and then goes back', async () => {
    await open();
    fireEvent.press(screen.getByTestId('joined-leave'));
    expect(leaveJoinedSession).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-yes'));
    });
    expect(leaveJoinedSession).toHaveBeenCalledWith('me-session');
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it('goes back from nowhere else, when the answer took a while', async () => {
    let answer: (result: {kind: 'ok'}) => void = () => {};
    jest.mocked(leaveJoinedSession).mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    await open();
    fireEvent.press(screen.getByTestId('joined-leave'));
    fireEvent.press(screen.getByTestId('confirm-yes'));
    fireEvent.press(screen.getByTestId('confirm-yes'));
    // They've opened something else over the page by now.
    mockIsStillInFront = false;
    await act(async () => answer({kind: 'ok'}));
    expect(leaveJoinedSession).toHaveBeenCalledTimes(1);
    expect(Navigation.goBack).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-yes')).toBeNull();
  });

  it('stays, and says so, when leaving did not work', async () => {
    const {raiseAppError} = jest.requireMock<{raiseAppError: jest.Mock}>(
      '@libs/ErrorUtils',
    );
    jest.mocked(leaveJoinedSession).mockResolvedValue({kind: 'offline'});
    await open();
    fireEvent.press(screen.getByTestId('joined-leave'));
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-yes'));
    });
    expect(raiseAppError).toHaveBeenCalledTimes(1);
    expect(Navigation.goBack).not.toHaveBeenCalled();
    expect(getCards()).toHaveLength(3);
  });

  it('says that yours is the only one left, with nobody to leave', async () => {
    setEntries({...TOGETHER, parts: [part('me')]});
    await open();
    expect(getCards()).toEqual(['me-session']);
    expect(screen.getByTestId('joined-page-alone')).toBeTruthy();
    expect(screen.queryByTestId('joined-leave')).toBeNull();
  });

  it('still lets you leave people whose sessions you cannot see', async () => {
    setEntries({
      ...TOGETHER,
      parts: [part('me')],
      others: [stranger('u1', 'Terka')],
    });
    await open();
    expect(screen.queryByTestId('joined-page-alone')).toBeNull();
    expect(screen.getByTestId('joined-leave')).toBeTruthy();
  });
});

describe('with nothing to show', () => {
  beforeEach(() => setEntries(NOTHING));

  it('waits for the first read', async () => {
    jest.mocked(openJoinedEntries).mockReturnValue(new Promise(() => {}));
    await open();
    expect(screen.getByTestId('joined-page-loading')).toBeTruthy();
    expect(screen.getByTestId('title')).toHaveTextContent(
      'joinedSessionPage.title',
    );
  });

  it('says they are gone, even if the feed still has some of them', async () => {
    setRead('not_found');
    setEntries({parts: [part('kuba'), part('jana')]});
    await open();
    expect(screen.getByTestId('joined-page-gone')).toBeTruthy();
    expect(screen.queryAllByTestId(/^card-/)).toHaveLength(0);
  });

  it('says the same once a read leaves none', async () => {
    setEntries({hasLoaded: true});
    await open();
    expect(screen.getByTestId('joined-page-gone')).toBeTruthy();
  });

  it('reads nothing offline and says why, and reads once it is back', async () => {
    setOffline(true);
    const {rerender} = await open();
    expect(screen.getByTestId('joined-page-offline')).toBeTruthy();
    expect(openJoinedEntries).not.toHaveBeenCalled();

    setOffline(false);
    rerender(React.cloneElement(page));
    await act(async () => {});
    expect(openJoinedEntries).toHaveBeenCalledTimes(1);
  });

  it('offers another try when it did not load', async () => {
    setRead('unknown');
    await open();
    expect(screen.getByTestId('joined-page-failed')).toBeTruthy();
    setRead('ok');
    setEntries(TOGETHER);
    await act(async () => {
      fireEvent.press(screen.getByTestId('joined-page-retry'));
    });
    expect(getCards()).toHaveLength(3);
  });

  it('shows what the device has when a read fails', async () => {
    setOffline(true);
    setEntries(TOGETHER);
    await open();
    expect(getCards()).toHaveLength(3);
  });
});

it('is not there with joined sessions off, and reads nothing', async () => {
  mockOf('@hooks/useJoinedSessionsEnabled').mockReturnValue(false);
  await open();
  expect(screen.getByTestId('not-found')).toBeTruthy();
  expect(openJoinedEntries).not.toHaveBeenCalled();
});
