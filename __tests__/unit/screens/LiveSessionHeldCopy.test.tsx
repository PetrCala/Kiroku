/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what each client holds */
/* eslint-disable rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only reads of the final Onyx state */

/**
 * Kiroku#1934. The live session screen keeps showing the last session it saw
 * once the live buffer is emptied, so that ending a session hands over to the
 * summary without a flash. The buffer is also emptied when the session is
 * ended or deleted on another device or in another tab, and the screen then
 * showed a copy whose buttons still wrote: End session created a deleted
 * session again, and Discard deleted an ended one.
 *
 * The real screen, window, details and actions on real Onyx, with only the
 * HTTP layer and the presentational children stubbed, so "sends nothing" means
 * no request was queued or left the device.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import Navigation from '@libs/Navigation/Navigation';
import * as SequentialQueue from '@libs/Network/SequentialQueue';
import LiveSessionScreen from '@screens/DrinkingSession/LiveSessionScreen';
import * as DS from '@userActions/DrinkingSession';
import * as PersistedRequests from '@userActions/PersistedRequests';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {
  DrinkingSession,
  DrinkingSessionList,
  SharedSession,
  UserDrinkingSessionsList,
} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

// Every request that leaves the device.
const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
      mockXhr(command, data) as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
  },
}));

jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'user-1'}}}),
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
}));
// The sequential queue only flushes from the leader client.
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));
jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);
jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => 'generated-id',
}));
jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));
jest.mock('@libs/getPlatform', () => ({
  __esModule: true,
  default: () => 'web',
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn(), dismissModal: jest.fn()},
}));
jest.mock('@libs/ErrorUtils', () => ({
  __esModule: true,
  raiseAppError: jest.fn(),
}));
jest.mock('@libs/SessionName', () => ({
  __esModule: true,
  getDefaultSessionName: () => 'Session',
  // The heading names the session on screen, so a test can tell whose copy
  // the window is showing.
  getSessionDisplayName: (session?: {id?: string}) =>
    `session ${session?.id ?? 'unknown'}`,
}));

// Whether the live screen is the focused one. A sub-screen on top blurs it.
const mockFocus = {isFocused: true};
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => mockFocus.isFocused,
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
// What the discard question says about the session. Its date pattern is a
// translation, which the mock above doesn't have.
jest.mock('@hooks/useSessionDescription', () => ({
  __esModule: true,
  default: () => ({name: 'Session', day: 'Dec 11', units: '3 units'}),
}));
const mockStyles = new Proxy(
  {},
  {
    get: (_target, name) => (name === 'sessionUnitCountText' ? () => ({}) : {}),
  },
);
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => mockStyles,
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({icon: '#000000'}),
}));
// One object for every render, as the real hook gives: the window recomputes
// its totals whenever the preferences change.
const mockPreferences = {
  drinks_to_units: {
    small_beer: 1,
    beer: 1,
    cocktail: 1,
    other: 1,
    strong_shot: 1,
    weak_shot: 1,
    wine: 1,
  },
  units_to_colors: {yellow: 5, orange: 10},
};
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
jest.mock('@hooks/useShouldShowCaptureUI', () => ({
  __esModule: true,
  default: () => false,
}));
jest.mock('@hooks/useSingleExecution', () => ({
  __esModule: true,
  default: () => ({singleExecution: (action: () => void) => action}),
}));
jest.mock('@hooks/useWaitForNavigation', () => ({
  __esModule: true,
  default: () => (action: () => void) => action,
}));

// The tabs' position is a shared value, and worklets' native part can't start
// in a test.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('@components/DrinkingSessionWindow/TogetherTab', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/JoinedSession/LeaveJoinedSessionModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/FullscreenLoadingIndicator', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  const {createElement} = require('react') as typeof React;
  return {
    __esModule: true,
    default: () => createElement(Text, null, 'loading indicator'),
  };
});
jest.mock('@components/LocationTaggingPrompt', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  return {__esModule: true, default: Text};
});
jest.mock('@components/Pressable', () => ({
  __esModule: true,
  PressableWithFeedback: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Pressable/PressableWithoutFeedback', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/RNTextInput', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Tooltip', () => ({
  __esModule: true,
  default: ({children}: {children: React.ReactNode}) => children,
}));
jest.mock('@components/Button', () => {
  const {Pressable, Text} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children?: React.ReactNode}>;
  };
  const {createElement} = require('react') as typeof React;
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      isDisabled,
    }: {
      text: string;
      onPress: () => void;
      isDisabled?: boolean;
    }) =>
      createElement(
        Pressable,
        {accessibilityRole: 'button', disabled: isDisabled, onPress},
        createElement(Text, null, text),
      ),
  };
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/ElapsedTime', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FillerView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkTypesView', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/DrinkingSessionWindow/AddDrinkPanel', () => ({
  __esModule: true,
  default: () => null,
}));
// The header's people control reaches the shared session reads and the
// avatar image; this screen test is about the held copy, not the people.
jest.mock('@components/DrinkingSessionWindow/LivePeopleButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/SharedSession/LeaveSessionModal', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@components/DrinkingSessionWindow/SessionDrinkList', () => ({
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

// The discard confirmation: whether it is up, and its Yes.
type DiscardModalProps = {isVisible: boolean; onConfirm: () => void};
const mockDiscardModal: {current: DiscardModalProps | null} = {current: null};
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: (props: DiscardModalProps & {danger?: boolean}) => {
    if (props.danger) {
      mockDiscardModal.current = props;
    }
    return null;
  },
}));

// The switches of the session details, by accessibility label.
const mockSwitches: Record<string, (isOn: boolean) => void> = {};
jest.mock('@components/Switch', () => ({
  __esModule: true,
  default: ({
    accessibilityLabel,
    onToggle,
  }: {
    accessibilityLabel: string;
    onToggle: (isOn: boolean) => void;
  }) => {
    mockSwitches[accessibilityLabel] = onToggle;
    return null;
  },
}));
jest.mock('@components/MenuItem', () => ({
  __esModule: true,
  default: ({rightComponent}: {rightComponent?: React.ReactNode}) =>
    rightComponent ?? null,
}));

jest.setTimeout(30000);

const ME = 'user-1';
const SESSION_ID = 'sess-live';
const OTHER_SESSION_ID = 'sess-other';
const SNAPSHOT_UPDATE_ID = 100;
const END_SESSION = 'liveSessionScreen.endSession';
const DISCARD = 'common.discard';
const PRIVATE_SWITCH = 'liveSessionScreen.privateSwitchLabel';

// The session as the server stores it (no `id` field), and as buffered.
const stored: DrinkingSession = {
  ...DSUtils.getEmptySession({
    type: CONST.SESSION.TYPES.LIVE,
    ongoing: true,
    start_time: Date.now() - 60 * 60 * 1000,
  }),
  drinks: {1000: {beer: 3}},
};
delete stored.id;
const live: DrinkingSession = {...stored, id: SESSION_ID};

const mockedNavigation = jest.mocked(Navigation);

type Data = Record<string, unknown>;
type AnyScreen = React.ComponentType<{
  route: {params: {sessionId: string}};
  navigation: unknown;
}>;
const Screen = LiveSessionScreen as unknown as AnyScreen;

async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 20; i++) {
      // eslint-disable-next-line no-await-in-loop -- sequential tick flush
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });
}

async function waitUntil(predicate: () => boolean): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > 10000) {
      throw new Error('waitUntil timed out');
    }
    // eslint-disable-next-line no-await-in-loop -- polling
    await settle();
  }
}

function readOnyx<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connect({
      key,
      callback: (value: unknown) => {
        Onyx.disconnect(connection);
        resolve(value as T | undefined);
      },
    });
  });
}

/** The session writes that were sent, plus the ones still queued. */
function sessionWrites(command: string): Data[] {
  const sent = mockXhr.mock.calls
    .filter(([sentCommand]) => sentCommand === command)
    .map(([, data]) => data as Data);
  const queued = PersistedRequests.getAll()
    .filter(request => request.command === command)
    .map(request => (request.data ?? {}) as Data);
  return [...sent, ...queued];
}

async function storedSession(): Promise<DrinkingSession | undefined> {
  const cached = await readOnyx<UserDrinkingSessionsList>(
    ONYXKEYS.CACHED_DRINKING_SESSIONS,
  );
  return cached?.[ME]?.[SESSION_ID];
}

async function renderLiveScreen(): Promise<void> {
  render(<Screen route={{params: {sessionId: SESSION_ID}}} navigation={{}} />);
  await settle();
}

/**
 * The other client's end or delete reaching this one: the cached sessions
 * change, and Home reconciles the live buffer with them.
 */
async function closeElsewhere(sessions: DrinkingSessionList): Promise<void> {
  await act(async () => {
    await Onyx.set(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[ME]: sessions});
    await DS.syncLocalLiveSessionData(sessions, SNAPSHOT_UPDATE_ID + 1);
  });
  await settle();
}

const deleteElsewhere = () => closeElsewhere({});
const endElsewhere = () =>
  closeElsewhere({
    [SESSION_ID]: {...stored, ongoing: false, end_time: Date.now()},
  });

async function press(label: string): Promise<void> {
  fireEvent.press(screen.getByText(label));
  await settle();
}

/** Answer Yes on the discard confirmation, whether or not it is showing. */
async function confirmDiscard(): Promise<void> {
  await act(async () => {
    mockDiscardModal.current?.onConfirm();
  });
  await settle();
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.useRealTimers();
  jest.clearAllMocks();
  mockXhr.mockImplementation(() =>
    Promise.resolve({jsonCode: 200, onyxData: []}),
  );
  mockFocus.isFocused = true;
  mockDiscardModal.current = null;
  SequentialQueue.resetQueue();
  await Onyx.clear();
  await Onyx.multiSet({
    // Resolve NetworkStore readiness (it waits for SESSION + CREDENTIALS).
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.CONFIG]: {
      feature_flags: {SESSION_OPS: false, SESSIONS_V2_SCHEMA: false},
    },
    // A live session this client has open, as the last snapshot listed it.
    [ONYXKEYS.ONGOING_SESSION_DATA]: live,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[ME]: {[SESSION_ID]: stored}},
    [ONYXKEYS.SESSIONS_SNAPSHOT_UPDATE_ID]: SNAPSHOT_UPDATE_ID,
  });
  await settle();
});

describe('a live session screen whose session was closed elsewhere', () => {
  it('sends no create when End session is pressed after a delete elsewhere', async () => {
    await renderLiveScreen();
    await deleteElsewhere();

    // The screen still shows the last copy it saw, with its buttons.
    expect(screen.getByText(`session ${SESSION_ID}`)).toBeTruthy();
    await press(END_SESSION);

    expect(sessionWrites(WRITE_COMMANDS.UPDATE_SESSION)).toHaveLength(0);
    expect(await storedSession()).toBeUndefined();
    expect(mockedNavigation.navigate).not.toHaveBeenCalled();
  });

  it('sends no delete when Discard is confirmed after an end elsewhere', async () => {
    await renderLiveScreen();
    await endElsewhere();

    // Discard no longer brings the confirmation up, and a Yes that got
    // through anyway deletes nothing.
    await press(DISCARD);
    expect(mockDiscardModal.current?.isVisible).toBe(false);
    await confirmDiscard();

    expect(sessionWrites(WRITE_COMMANDS.DELETE_SESSION)).toHaveLength(0);
    expect((await storedSession())?.ongoing).toBe(false);
  });

  it('closes a discard confirmation that was up when the session ended elsewhere', async () => {
    await renderLiveScreen();
    await press(DISCARD);
    expect(mockDiscardModal.current?.isVisible).toBe(true);

    await endElsewhere();
    expect(mockDiscardModal.current?.isVisible).toBe(false);
    await confirmDiscard();

    expect(sessionWrites(WRITE_COMMANDS.DELETE_SESSION)).toHaveLength(0);
    expect((await storedSession())?.ongoing).toBe(false);
  });

  it('does not write the copy back when it is made private after a delete elsewhere', async () => {
    await renderLiveScreen();
    await deleteElsewhere();

    await act(async () => {
      mockSwitches[PRIVATE_SWITCH]?.(true);
    });
    await settle();

    expect(sessionWrites(WRITE_COMMANDS.UPDATE_SESSION)).toHaveLength(0);
    expect(await storedSession()).toBeUndefined();
  });

  it.each([
    {name: 'deleted', close: deleteElsewhere},
    {name: 'ended', close: endElsewhere},
  ])(
    'leaves the live screen once when the session is $name elsewhere',
    async ({close}) => {
      await renderLiveScreen();
      expect(mockedNavigation.dismissModal).not.toHaveBeenCalled();

      await close();
      expect(mockedNavigation.dismissModal).toHaveBeenCalledTimes(1);

      // Later renders of the copy do not leave a second time.
      screen.rerender(
        <Screen route={{params: {sessionId: SESSION_ID}}} navigation={{}} />,
      );
      await settle();
      expect(mockedNavigation.dismissModal).toHaveBeenCalledTimes(1);
      expect(mockedNavigation.navigate).not.toHaveBeenCalled();
    },
  );

  it('leaves once the user leaves the shared session, before the server says so', async () => {
    const member = {role: 'member', status: 'active'};
    const sharedKey =
      `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION_ID}` as const;
    await Onyx.set(sharedKey, {
      ongoing: true,
      members: {[ME]: member},
    } as unknown as SharedSession);
    await renderLiveScreen();
    expect(mockedNavigation.dismissModal).not.toHaveBeenCalled();

    await act(async () => {
      await Onyx.merge(sharedKey, {
        members: {[ME]: {pending_removal: true}},
      } as unknown as SharedSession);
    });
    await settle();
    expect(mockedNavigation.dismissModal).toHaveBeenCalledTimes(1);
    // The session itself waits for the answer.
    expect((await storedSession())?.ongoing).toBe(true);
  });

  it('ends on the summary when the host removed the user, which says so', async () => {
    await renderLiveScreen();
    await closeElsewhere({
      [SESSION_ID]: {
        ...stored,
        ongoing: false,
        end_time: Date.now(),
        shared: true,
        member_status: 'removed',
      },
    });
    expect(mockedNavigation.navigate).toHaveBeenCalledTimes(1);
    expect(mockedNavigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION_ID),
      CONST.NAVIGATION.TYPE.UP,
    );
    expect(mockedNavigation.dismissModal).not.toHaveBeenCalled();
  });

  it.each([
    ['ended', {}, undefined],
    [
      'went on without the user',
      {member_status: 'removed' as const},
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION_ID),
    ],
  ])(
    'leaves the same way when the shared session %s and the one kept separate took its place',
    async (_how, change, summary) => {
      await renderLiveScreen();
      await act(async () => {
        await Onyx.multiSet({
          [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {
            [ME]: {
              [SESSION_ID]: {
                ...stored,
                ongoing: false,
                shared: true,
                ...change,
              },
            },
          },
          [ONYXKEYS.ONGOING_SESSION_DATA]: {...stored, id: OTHER_SESSION_ID},
        });
      });
      await settle();

      expect(mockedNavigation.dismissModal).toHaveBeenCalledTimes(
        summary ? 0 : 1,
      );
      expect(mockedNavigation.navigate.mock.calls.map(([to]) => to)).toEqual(
        summary ? [summary] : [],
      );
    },
  );

  it('waits for a sub-screen on top to close before leaving', async () => {
    await renderLiveScreen();
    mockFocus.isFocused = false;
    screen.rerender(
      <Screen route={{params: {sessionId: SESSION_ID}}} navigation={{}} />,
    );
    await deleteElsewhere();
    expect(mockedNavigation.dismissModal).not.toHaveBeenCalled();

    mockFocus.isFocused = true;
    screen.rerender(
      <Screen route={{params: {sessionId: SESSION_ID}}} navigation={{}} />,
    );
    await settle();
    expect(mockedNavigation.dismissModal).toHaveBeenCalledTimes(1);
  });

  it('does not take over a different session the buffer is handed afterwards', async () => {
    await renderLiveScreen();
    await deleteElsewhere();

    // Home resumes another live session the server lists.
    const other: DrinkingSession = {...stored, id: OTHER_SESSION_ID};
    await act(async () => {
      await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, other);
    });
    await settle();

    // Still the copy of this screen's session, and still not writable: End
    // session here would save the other session under this screen's id.
    expect(screen.getByText(`session ${SESSION_ID}`)).toBeTruthy();
    expect(screen.queryByText(`session ${OTHER_SESSION_ID}`)).toBeNull();
    await press(END_SESSION);

    expect(sessionWrites(WRITE_COMMANDS.UPDATE_SESSION)).toHaveLength(0);
    expect(
      (await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA))?.id,
    ).toBe(OTHER_SESSION_ID);
  });
});

describe("the live session screen's own end and discard", () => {
  it('saves the session and hands over to its summary, with no loader in between', async () => {
    await renderLiveScreen();
    await press(END_SESSION);
    await waitUntil(() => mockXhr.mock.calls.length > 0);

    const writes = sessionWrites(WRITE_COMMANDS.UPDATE_SESSION);
    expect(writes).toHaveLength(1);
    expect(writes[0].sessionId).toBe(SESSION_ID);
    expect((await storedSession())?.ongoing).toBe(false);

    expect(mockedNavigation.navigate).toHaveBeenCalledTimes(1);
    expect(mockedNavigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION_ID),
      CONST.NAVIGATION.TYPE.UP,
    );
    // The buffer is empty now, and that is no reason to leave: the summary
    // replaces the screen, which keeps its content until then.
    expect(
      await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA),
    ).toBeUndefined();
    expect(mockedNavigation.dismissModal).not.toHaveBeenCalled();
    expect(screen.getByText(`session ${SESSION_ID}`)).toBeTruthy();
    expect(screen.queryByText('loading indicator')).toBeNull();
  });

  it('does not save twice when End session is pressed again on the way out', async () => {
    await renderLiveScreen();
    await press(END_SESSION);
    await press(END_SESSION);
    await waitUntil(() => mockXhr.mock.calls.length > 0);
    await settle();

    expect(sessionWrites(WRITE_COMMANDS.UPDATE_SESSION)).toHaveLength(1);
    expect(mockedNavigation.navigate).toHaveBeenCalledTimes(1);
  });

  it('deletes the session and leaves once when Discard is confirmed', async () => {
    await renderLiveScreen();
    await press(DISCARD);
    expect(mockDiscardModal.current?.isVisible).toBe(true);
    await confirmDiscard();
    await waitUntil(() => mockXhr.mock.calls.length > 0);

    const writes = sessionWrites(WRITE_COMMANDS.DELETE_SESSION);
    expect(writes).toHaveLength(1);
    expect(writes[0].sessionId).toBe(SESSION_ID);
    expect(await storedSession()).toBeUndefined();
    expect(mockedNavigation.dismissModal).toHaveBeenCalledTimes(1);
    expect(mockedNavigation.navigate).not.toHaveBeenCalled();
  });

  it('still lets a buffered session be made private', async () => {
    await renderLiveScreen();
    await act(async () => {
      mockSwitches[PRIVATE_SWITCH]?.(true);
    });
    await settle();

    expect(
      (await readOnyx<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA))
        ?.visibility,
    ).toBe(CONST.SESSION.VISIBILITY.PRIVATE);
    // The change goes out with the debounced live persist.
    await waitUntil(
      () => sessionWrites(WRITE_COMMANDS.UPDATE_SESSION).length > 0,
    );
  });
});

describe('the live session screen before its session is there', () => {
  it('shows the loader and stays while the buffer is empty', async () => {
    await act(async () => {
      await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null);
    });
    await renderLiveScreen();

    expect(screen.getByText('loading indicator')).toBeTruthy();
    expect(mockedNavigation.dismissModal).not.toHaveBeenCalled();

    await act(async () => {
      await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, live);
    });
    await settle();
    expect(screen.getByText(`session ${SESSION_ID}`)).toBeTruthy();
    expect(mockedNavigation.dismissModal).not.toHaveBeenCalled();
  });
});
