/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/no-api-in-views -- this test reads the mocked API pipeline under the sheet; it is not a view */

/**
 * The location sheet over a live session. A drink logged from Home opens the
 * session, so it is there before the sheet can ask: a yes has to reach it too,
 * and nothing else the sheet has no business with.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import LocationTaggingPrompt from '@components/LocationTaggingPrompt';
import * as API from '@libs/API';
import {WRITE_COMMANDS} from '@libs/API/types';
import CONST from '@src/CONST';
import type {DrinkingSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const NOW = 1_700_000_000_000;
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const LOCATION = {latitude: 1, longitude: 2, capturedAt: NOW};

jest.mock('@libs/API', () => ({write: jest.fn()}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'uid-A'}}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {},
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));

jest.mock('@libs/Permissions/canRequestPermission', () => ({
  __esModule: true,
  default: () => Promise.resolve(true),
}));
const mockIsGranted = jest.fn(() => true);
jest.mock('@libs/Permissions/requestPermission', () => ({
  __esModule: true,
  default: () => Promise.resolve(mockIsGranted()),
}));
jest.mock('@libs/Permissions/checkPermission', () => ({
  __esModule: true,
  default: () => Promise.resolve(mockIsGranted()),
}));
jest.mock('@libs/getCurrentLocation', () => ({
  __esModule: true,
  default: () => Promise.resolve({latitude: 1, longitude: 2, capturedAt: NOW}),
}));

jest.mock('@components/ConfirmModal', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<{
      accessibilityRole: 'button';
      onPress: () => void;
      testID: string;
    }>;
  };
  return {
    __esModule: true,
    default: ({
      isVisible,
      onConfirm,
    }: {
      isVisible: boolean;
      onConfirm: () => void;
    }) =>
      isVisible ? (
        <TouchableOpacity
          accessibilityRole="button"
          onPress={onConfirm}
          testID="continue"
        />
      ) : null,
  };
});

function entry(ts: number, overrides: Partial<SessionEntry> = {}) {
  return {
    ts,
    key: CONST.DRINKS.KEYS.BEER,
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: 'uid-A',
    target_uid: 'uid-A',
    created_at: ts,
    ...overrides,
  };
}

function live(entries: Record<string, SessionEntry>): DrinkingSession {
  return {
    id: 'live',
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: NOW,
    ongoing: true,
    entries,
  };
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i++) {
      // eslint-disable-next-line no-await-in-loop -- one step of the promise chain at a time
      await Promise.resolve();
    }
  });
}

async function answer(session: DrinkingSession | undefined) {
  render(<LocationTaggingPrompt session={session} />);
  await settle();
  fireEvent.press(screen.getByTestId('continue'));
  await settle();
}

/** The writes so far, each as its command and what it carries. */
function writes(): unknown[] {
  return jest
    .mocked(API.write)
    .mock.calls.map(([command, parameters]) => [command, parameters]);
}

const TURNED_ON = [
  WRITE_COMMANDS.UPDATE_PREFERENCES,
  {location_prompt_seen: true, track_location_during_sessions: true},
];
const captured = (timestamp: number) => [
  WRITE_COMMANDS.CAPTURE_SESSION_LOCATION,
  {sessionId: 'live', timestamp, location: LOCATION},
];

beforeEach(() => {
  jest.clearAllMocks();
  mockIsGranted.mockReturnValue(true);
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('LocationTaggingPrompt', () => {
  it('tags the drink that opened the session, once the user allows it', async () => {
    const ts = NOW - 10 * SECOND;
    await answer(live({a: entry(ts)}));

    expect(writes()).toEqual([TURNED_ON, captured(ts)]);
  });

  it('does the same on a legacy session', async () => {
    const ts = NOW - 10 * SECOND;
    await answer({
      id: 'live',
      start_time: ts,
      ongoing: true,
      drinks: {[ts]: {beer: 1}},
    });

    expect(writes()).toEqual([TURNED_ON, captured(ts)]);
  });

  it('tags a round once: it is several drinks at one time', async () => {
    const ts = NOW - 10 * SECOND;
    await answer(live({a: entry(ts), b: entry(ts, {target_uid: 'uid-B'})}));

    expect(writes()).toEqual([TURNED_ON, captured(ts)]);
  });

  it('leaves out an older drink and one that somebody else logged', async () => {
    await answer(
      live({
        a: entry(NOW - 30 * MINUTE),
        b: entry(NOW - 10 * SECOND, {author_uid: 'uid-B'}),
      }),
    );

    expect(writes()).toEqual([TURNED_ON]);
  });

  it('tags nothing in a session that has ended', async () => {
    await answer({
      ...live({a: entry(NOW - 10 * SECOND)}),
      ongoing: false,
    });

    expect(writes()).toEqual([TURNED_ON]);
  });

  it('tags nothing when the user refuses', async () => {
    mockIsGranted.mockReturnValue(false);
    await answer(live({a: entry(NOW - 10 * SECOND)}));

    expect(writes()).toEqual([
      [WRITE_COMMANDS.UPDATE_PREFERENCES, {location_prompt_seen: true}],
    ]);
  });
});
