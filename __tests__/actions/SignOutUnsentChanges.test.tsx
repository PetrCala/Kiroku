/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model the device */
/* eslint-disable rulesdir/no-api-in-views, rulesdir/no-multiple-api-calls -- this test queues writes itself */

/**
 * Signing out drops the request queue, so the sign-out prompt has to say when
 * something in it hasn't been sent. Runs the real write pipeline (API.write ->
 * SequentialQueue -> PersistedRequests) with only the HTTP layer stubbed.
 */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import SignOutConfirmModal from '@components/SignOutConfirmModal';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import * as PersistedRequests from '@userActions/PersistedRequests';
import * as Session from '@userActions/Session';
import ONYXKEYS from '@src/ONYXKEYS';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

// `cleanupSession` reaches App.ts, which listens to AppState at module load.
jest.mock('react-native', () => {
  const ReactNative =
    jest.requireActual<Record<PropertyKey, unknown>>('react-native');
  return new Proxy(ReactNative, {
    get: (target, prop) =>
      prop === 'AppState'
        ? {addEventListener: jest.fn(() => ({remove: jest.fn()}))}
        : target[prop],
  });
});

const mockXhr = jest.fn(() => Promise.resolve({jsonCode: 200, onyxData: []}));
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: () => mockXhr(),
    cancelPendingRequests: jest.fn(),
  },
}));

jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'user-1'}}),
}));

// The sequential queue only flushes from the leader client.
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));

jest.mock('@libs/Pusher/pusher', () => ({
  getPusherSocketID: () => '',
  disconnect: jest.fn(),
}));

jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);

jest.mock('@libs/Navigation/Navigation', () => ({
  navigate: jest.fn(),
  setParams: jest.fn(),
  isNavigationReady: () => Promise.resolve(),
}));

jest.mock('@libs/Navigation/navigationRef', () => ({current: null}));

// Reaches the purchases SDK, which needs its native module.
jest.mock('@userActions/Subscriptions', () => ({forget: jest.fn()}));

jest.mock('@userActions/Session/clearCache', () => ({
  __esModule: true,
  default: () => Promise.resolve(),
}));

jest.mock('@userActions/Timing', () => ({
  __esModule: true,
  default: {clearData: jest.fn()},
}));

jest.mock('@libs/generatePushID', () => ({
  __esModule: true,
  default: () => 'generated-id',
}));

// The prompt is rendered without the provider that says whether we're offline.
let mockIsOffline = false;
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));

jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));

jest.mock('@components/ConfirmModal', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<{testID?: string; children?: React.ReactNode}>;
  };
  return {
    __esModule: true,
    default: ({prompt}: {prompt: string}) => (
      <Text testID="prompt">{prompt}</Text>
    ),
  };
});

jest.setTimeout(30000);

const ORDINARY = 'settingsScreen.signOutConfirmationText';
const SESSIONS = 'settingsScreen.signOutUnsentSessionsText';
const CHANGES = 'settingsScreen.signOutUnsentChangesText';

// Flush microtasks + a few macrotask ticks so real Onyx writes and the
// SequentialQueue settle (jsdom lacks setImmediate, so avoid it).
async function settle(): Promise<void> {
  await act(async () => {
    for (let i = 0; i < 8; i++) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise<void>(resolve => {
        setTimeout(resolve, 0);
      });
    }
  });
}

async function setOffline(isOffline: boolean): Promise<void> {
  mockIsOffline = isOffline;
  await act(() => Onyx.merge(ONYXKEYS.NETWORK, {isOffline}));
  await settle();
}

function write(command: typeof WRITE_COMMANDS.UPDATE_SESSION) {
  return act(async () => {
    await API.write(command, {
      sessionId: 'session-1',
      session: {
        start_time: 0,
        end_time: 0,
        blackout: false,
        note: '',
        timezone: 'Europe/Prague',
        type: 'live',
        ongoing: true,
      },
      sessionIsLive: true,
    });
  });
}

async function renderPrompt() {
  render(
    <SignOutConfirmModal isVisible onConfirm={() => {}} onCancel={() => {}} />,
  );
  await settle();
}

function shownPrompt(): unknown {
  return screen.getByTestId('prompt').props.children;
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  await act(async () => {
    await PersistedRequests.clear();
    await Onyx.clear();
  });
  await setOffline(true);
  mockXhr.mockClear();
});

describe('the sign-out prompt and the request queue', () => {
  it('asks the usual question when nothing is waiting', async () => {
    await renderPrompt();

    expect(shownPrompt()).toBe(ORDINARY);
  });

  it('warns about a drink logged offline, which signing out does drop', async () => {
    await write(WRITE_COMMANDS.UPDATE_SESSION);
    await renderPrompt();

    expect(shownPrompt()).toBe(SESSIONS);
    expect(PersistedRequests.getAll()).toHaveLength(1);

    await act(async () => {
      Session.cleanupSession();
    });
    await settle();

    expect(PersistedRequests.getAll()).toEqual([]);
    expect(mockXhr).not.toHaveBeenCalled();
  });

  it('warns about other changes without mentioning drinks', async () => {
    await act(async () => {
      await API.write(WRITE_COMMANDS.UNBLOCK_USER, {otherUserId: 'user-2'});
    });
    await renderPrompt();

    expect(shownPrompt()).toBe(CHANGES);
  });

  it('keeps the usual question when only the app has something queued', async () => {
    await act(async () => {
      await API.write(WRITE_COMMANDS.SYNC_USER_STATUS, {});
    });
    await renderPrompt();

    expect(PersistedRequests.getAll()).toHaveLength(1);
    expect(shownPrompt()).toBe(ORDINARY);
  });

  it('drops the warning once the queue has been sent', async () => {
    await write(WRITE_COMMANDS.UPDATE_SESSION);
    await renderPrompt();
    expect(shownPrompt()).toBe(SESSIONS);

    await setOffline(false);
    await settle();

    expect(mockXhr).toHaveBeenCalledTimes(1);
    expect(shownPrompt()).toBe(ORDINARY);
  });

  // Once another write is added, the one being sent is gone from the stored
  // queue. A location capture does this right after every drink.
  it('keeps warning while a drink is being sent, and when that send fails', async () => {
    let failSend: (error: Error) => void = () => {};
    mockXhr.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          failSend = reject;
        }),
    );
    await setOffline(false);
    await write(WRITE_COMMANDS.UPDATE_SESSION);
    await settle();
    await act(async () => {
      await API.write(WRITE_COMMANDS.SYNC_USER_STATUS, {});
    });
    await renderPrompt();

    expect(shownPrompt()).toBe(SESSIONS);

    await setOffline(true);
    await act(async () => {
      failSend(new Error('Failed to fetch'));
    });
    await settle();

    expect(shownPrompt()).toBe(SESSIONS);
  });

  it('warns about live drinks that no save has delivered', async () => {
    await act(() =>
      Onyx.multiSet({
        [ONYXKEYS.ONGOING_SESSION_DATA]: {id: 'session-1', ongoing: true},
        [ONYXKEYS.ONGOING_SESSION_SYNC]: {
          sessionId: 'session-1',
          editedAt: 2,
          syncedAt: 1,
        },
      }),
    );
    await renderPrompt();

    expect(shownPrompt()).toBe(SESSIONS);

    await act(() => Onyx.merge(ONYXKEYS.ONGOING_SESSION_SYNC, {syncedAt: 2}));
    await settle();

    expect(shownPrompt()).toBe(ORDINARY);
  });

  it('warns about a session delete held while offline, not online', async () => {
    await act(() =>
      Onyx.merge(ONYXKEYS.HELD_SESSION_DELETE, {sessionId: 'session-1'}),
    );
    await renderPrompt();

    expect(shownPrompt()).toBe(SESSIONS);

    await setOffline(false);
    screen.rerender(
      <SignOutConfirmModal
        isVisible
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );

    expect(shownPrompt()).toBe(ORDINARY);
  });

  it('warns about a session save the server refused and the app kept', async () => {
    await act(() =>
      Onyx.merge(ONYXKEYS.UNSYNCED_SESSION_WRITES, {
        'session-1': {sessionId: 'session-1'},
      }),
    );
    await renderPrompt();

    expect(shownPrompt()).toBe(SESSIONS);
  });
});
