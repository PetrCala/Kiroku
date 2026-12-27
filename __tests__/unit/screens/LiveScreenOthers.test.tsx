/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds and is sent */

/**
 * The live screen with other people's sessions joined to it, on the real Onyx:
 * their numbers change as they log, and what adds a drink isn't drawn again for
 * it. How the numbers look is in `LivePeopleCard.test`.
 */
import React from 'react';
import {act, render, screen, within} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import DrinkingSessionWindow from '@components/DrinkingSessionWindow';
import {readOnce} from '@libs/JoinedEntriesReads';
import {getFeedItemId} from '@libs/SessionFeed';
import {openJoinedEntries} from '@userActions/JoinedSession';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {DrinkingSession} from '@src/types/onyx';

const LINK = '-Link';
const LINK_KEY = `${ONYXKEYS.COLLECTION.JOINED_SESSION}${LINK}` as const;
const ENTRIES_KEY = `${ONYXKEYS.COLLECTION.JOINED_ENTRIES}${LINK}` as const;
const START = Date.now() - 3 * 60 * 60 * 1000;

let mockIsEnabled = true;
jest.mock('@hooks/useJoinedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => 'web',
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: false}),
}));
jest.mock('@userActions/JoinedSession', () => ({
  openJoinedEntries: jest.fn(),
  openJoinedSession: jest.fn(),
}));
jest.mock('@userActions/App', () => ({
  __esModule: true,
  setLoadingText: jest.fn(),
}));
jest.mock('@userActions/DrinkingSession', () => ({__esModule: true}));
jest.mock('@userActions/DrinkRemoval', () => ({__esModule: true}));
jest.mock('@userActions/SessionDelete', () => ({__esModule: true}));
jest.mock('@userActions/SharedSessionOps', () => ({__esModule: true}));
jest.mock('@libs/ErrorUtils', () => ({__esModule: true}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));

const mockTranslate = (key: string) => key;
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: mockTranslate}),
}));
jest.mock('@hooks/useSessionDescription', () => ({
  __esModule: true,
  default: () => ({name: 'Friday', day: 'Dec 11', units: '6 units'}),
}));
const mockStyles = new Proxy({}, {get: () => () => ({})});
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => mockStyles,
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getTextColorStyle: () => ({})}),
}));
const mockTheme = {
  text: '#000000',
  cardBG: '#FFFFFF',
  appBG: '#FFFFFF',
  icon: '#777777',
};
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => mockTheme,
}));
const mockScreen = {windowHeight: 812, windowWidth: 375};
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockScreen,
}));
jest.mock('@hooks/useSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({top: 0, bottom: 0, left: 0, right: 0}),
}));
const mockPreferences = {
  drinks_to_units: {beer: 1},
  units_to_colors: {yellow: 5, orange: 10},
};
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
const mockUserDataList = {
  me: {friends: {kuba: true, jana: true}},
  kuba: {preferences: mockPreferences},
  jana: {preferences: mockPreferences},
};
jest.mock('@components/OnyxProvider', () => ({
  __esModule: true,
  useUserData: () => mockUserDataList,
}));
jest.mock('@hooks/useShouldShowCaptureUI', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useSharedSessionAccess', () => ({
  __esModule: true,
  default: () => ({isShared: false, canEnd: true, canSetTimes: true}),
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Text', () => ({
  __esModule: true,
  default: jest.requireActual<{Text: React.ComponentType}>('react-native').Text,
}));
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: jest.requireActual<{Pressable: React.ComponentType}>(
    'react-native',
  ).Pressable,
}));
jest.mock('@components/Button', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkTypesView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ElapsedTime', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FillerView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/OfflineIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SessionDetailsWindow', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SharedSession/LeaveSessionModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/LivePeopleButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionHeader', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionTabs', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionDetailsTab', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionUndoToast', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/SessionSummaryRow', () => {
  const {View} = jest.requireActual<{
    View: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {__esModule: true, default: () => <View testID="own-totals" />};
});
// The tabs' position is a shared value, and worklets' native part can't start
// in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@components/DrinkingSessionWindow/SessionTabPager', () => ({
  __esModule: true,
  default: ({addPanel}: {addPanel: React.ReactNode}) => addPanel,
}));
const mockList = jest.fn<void, [{isOneRow?: boolean}]>();
jest.mock('@components/DrinkingSessionWindow/SessionDrinkList', () => ({
  __esModule: true,
  default: (props: {isOneRow?: boolean}) => {
    mockList(props);
    return null;
  },
}));
// The wheel and Add: how often they're drawn, and whether they stay.
const mockPanelDrawn = jest.fn();
const mockPanelMounted = jest.fn();
jest.mock('@components/DrinkingSessionWindow/AddDrinkPanel', () => {
  const {useEffect} = jest.requireActual<{
    useEffect: (effect: () => void, deps: unknown[]) => void;
  }>('react');
  return {
    __esModule: true,
    default: function AddDrinkPanel() {
      mockPanelDrawn();
      useEffect(() => {
        mockPanelMounted();
      }, []);
      return null;
    },
  };
});

const beer = (ts: number, extra: Record<string, unknown> = {}) => ({
  ts,
  key: 'beer',
  count: 1,
  source: 'phone',
  ...extra,
});

/** One person's session as a read and a push have it. */
const wire = (owner: string, beers: number) => ({
  [getFeedItemId(owner, `${owner}s`)]: {
    owner_uid: owner,
    session_id: `${owner}s`,
    joined_id: LINK,
    session: {
      schema_version: CONST.SESSION.SCHEMA_VERSION,
      start_time: START,
      ongoing: true,
      entries: Object.fromEntries(
        Array.from({length: beers}, (_, index) => [
          `${owner}-${index}`,
          beer(START + index + 1),
        ]),
      ),
    },
  },
});

const link = (...people: string[]) => ({
  id: LINK,
  members: Object.fromEntries(
    ['me', ...people].map((userID, index) => [
      userID,
      {status: 'active', session_id: `${userID}s`, joined_at: index + 1},
    ]),
  ),
  member_profiles: Object.fromEntries(
    ['me', ...people].map(userID => [
      userID,
      {display_name: userID, photo_url: ''},
    ]),
  ),
});

const mySession = (entries: Record<string, unknown> = {}): DrinkingSession =>
  ({
    id: 'mes',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    joined_id: LINK,
    start_time: START,
    end_time: START,
    timezone: 'Europe/Prague',
    entries: {mine: beer(START + 1), ...entries},
  }) as unknown as DrinkingSession;

const settle = () =>
  act(
    () =>
      new Promise<void>(resolve => {
        setTimeout(resolve, 20);
      }),
  );
/** What a push does. */
const push = async (key: string, value: unknown) => {
  await act(async () => {
    await Onyx.update([
      {onyxMethod: Onyx.METHOD.MERGE, key, value},
    ] as unknown as Parameters<typeof Onyx.update>[0]);
  });
  await settle();
};

const live = (session: DrinkingSession) => (
  <DrinkingSessionWindow
    onNavigateBack={jest.fn()}
    sessionId="mes"
    session={session}
    onyxKey={ONYXKEYS.ONGOING_SESSION_DATA}
    type={CONST.SESSION.TYPES.LIVE}
  />
);
const open = async (session = mySession()) => {
  const view = render(live(session));
  await settle();
  return view;
};
const row = (userID: string) => screen.getByTestId(`joined-live-row-${userID}`);

beforeAll(() => Onyx.init({keys: ONYXKEYS}));
beforeEach(async () => {
  mockIsEnabled = true;
  await Onyx.clear();
  await Onyx.multiSet({
    [LINK_KEY]: link('kuba'),
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {me: {mes: mySession()}},
  } as unknown as Parameters<typeof Onyx.multiSet>[0]);
  jest.mocked(openJoinedEntries).mockImplementation(joinedID =>
    readOnce(joinedID, async () => {
      await Onyx.set(ENTRIES_KEY, {
        as_of: Date.now(),
        items: {...wire('kuba', 1), ...wire('jana', 2)},
      } as never);
      return {kind: 'ok'};
    }),
  );
  await settle();
  jest.clearAllMocks();
});

it("changes somebody's number as they log, without drawing the wheel again", async () => {
  await open();
  expect(row('kuba')).toHaveTextContent('kubahomeScreen.feed.live11');
  const drawn = mockPanelDrawn.mock.calls.length;
  const listDrawn = mockList.mock.calls.length;

  await push(ENTRIES_KEY, {as_of: Date.now(), items: wire('kuba', 3)});
  expect(row('kuba')).toHaveTextContent('kubahomeScreen.feed.live33');
  expect(mockPanelDrawn).toHaveBeenCalledTimes(drawn);
  expect(mockList).toHaveBeenCalledTimes(listDrawn);
});

it('leaves the wheel where it is when the first one joins, and says less above it', async () => {
  await act(async () => {
    await Onyx.set(LINK_KEY, link() as never);
  });
  await open();
  expect(screen.getByTestId('own-totals')).toBeTruthy();
  expect(mockList.mock.lastCall?.[0].isOneRow).toBe(false);

  await push(LINK_KEY, link('kuba'));
  expect(screen.queryByTestId('own-totals')).toBeNull();
  expect(screen.getByTestId('session-total-units')).toHaveTextContent('1');
  expect(row('kuba')).toBeTruthy();
  expect(mockList.mock.lastCall?.[0].isOneRow).toBe(true);
  expect(mockPanelMounted).toHaveBeenCalledTimes(1);
});

it('goes back to the own totals once the last one has left', async () => {
  await open();
  await push(LINK_KEY, {members: {kuba: null}});
  expect(screen.getByTestId('own-totals')).toBeTruthy();
  expect(screen.queryByTestId('joined-live')).toBeNull();
  expect(mockPanelMounted).toHaveBeenCalledTimes(1);
});

it('lays the note about a round over the card, whose lines stay', async () => {
  const {rerender} = await open();
  const poured = {
    theirs: beer(START + 2, {
      author_uid: 'kuba',
      target_uid: 'me',
      poured_by: 'kuba',
      round_id: 'r1',
      created_at: Date.now(),
    }),
  };
  rerender(live(mySession(poured)));
  await settle();
  const note = screen.getByTestId('poured-drink-note');
  expect(within(note).getByTestId('poured-drink-note-action')).toBeTruthy();
  expect(screen.getByTestId('session-total-units')).toHaveTextContent('2');
  expect(row('kuba')).toHaveTextContent('kubahomeScreen.feed.live11');
  // Beside the button to everybody, not inside it.
  expect(
    within(screen.getByTestId('joined-live')).queryByTestId(
      'poured-drink-note',
    ),
  ).toBeNull();
});

it('is as it was with joined sessions off, and asks for nothing', async () => {
  mockIsEnabled = false;
  await open();
  expect(screen.getByTestId('own-totals')).toBeTruthy();
  expect(screen.queryByTestId('joined-live')).toBeNull();
  expect(mockList.mock.lastCall?.[0].isOneRow).toBe(false);
  expect(openJoinedEntries).not.toHaveBeenCalled();
});
