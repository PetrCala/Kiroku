/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The start logic that the plus button and Home's first drinks share: a live
 * session that is already on is opened, never replaced, and a failed start
 * leaves nothing behind.
 */
import {act, renderHook} from '@testing-library/react-native';
import showAlert from '@components/Alert';
import useStartSession from '@hooks/useStartSession';
import type {StartSession} from '@hooks/useStartSession';
import * as ErrorUtils from '@libs/ErrorUtils';
import Navigation from '@libs/Navigation/Navigation';
import * as App from '@userActions/App';
import * as DS from '@userActions/DrinkingSession';
import ERRORS from '@src/ERRORS';
import type {DrinkingSession} from '@src/types/onyx';

let mockLiveSession: Partial<DrinkingSession> | undefined;
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [mockLiveSession, {status: 'loaded'}],
}));
let mockIsLeaving = false;
jest.mock('@hooks/useIsLeavingSession', () => ({
  useIsLeavingLiveSession: () => mockIsLeaving,
}));
let mockSessions: Record<string, unknown> | undefined;
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockSessions,
}));
jest.mock('@libs/DateUtils', () => ({
  __esModule: true,
  default: {
    getCurrentTimezone: () => 'Europe/Prague',
    getToday: () => '2026-12-10',
  },
}));
let mockStartedSession: DrinkingSession | undefined;
jest.mock('@libs/DrinkingSessionUtils', () => ({
  getDrinkingSessionData: (id: string) =>
    mockStartedSession?.id === id ? mockStartedSession : undefined,
  getDayEntryStart: (day: string) => ({
    startTime: Date.parse(`${day}T00:00:00+01:00`),
    timezone: 'Europe/Prague',
  }),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-A'}}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@libs/ErrorUtils', () => ({raiseAppError: jest.fn()}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@userActions/App', () => ({
  setLoadingText: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/DrinkingSession', () => ({
  startLiveDrinkingSession: jest.fn(),
  navigateToOngoingSessionScreen: jest.fn(),
  setIsCreatingNewSession: jest.fn(() => Promise.resolve()),
  getNewSessionToEdit: jest.fn(),
}));

const NEW_SESSION: DrinkingSession = {id: 'new', start_time: 1, ongoing: true};
const mockedStart = jest.mocked(DS.startLiveDrinkingSession);
const mockedCreate = jest.mocked(DS.getNewSessionToEdit);
const onStarted = jest.fn();

async function run<TResult>(
  start: (hook: StartSession) => Promise<TResult>,
): Promise<TResult | undefined> {
  const {result} = renderHook(() => useStartSession());
  let answer: TResult | undefined;
  await act(async () => {
    answer = await start(result.current);
  });
  return answer;
}

const startLive = () =>
  run(hook => hook.startLiveDrinkingSession('first_drinks', onStarted));
const createEdit = () =>
  run(hook => hook.createEditDrinkingSession('plus_other_day'));

beforeEach(() => {
  jest.clearAllMocks();
  mockLiveSession = undefined;
  mockIsLeaving = false;
  mockSessions = {};
  mockStartedSession = NEW_SESSION;
  mockedStart.mockResolvedValue('new');
});

describe('startLiveDrinkingSession', () => {
  it('starts one, hands it over, then opens it', async () => {
    onStarted.mockImplementation(() => {
      expect(DS.navigateToOngoingSessionScreen).not.toHaveBeenCalled();
    });

    expect(await startLive()).toBe(true);

    expect(mockedStart).toHaveBeenCalledWith(
      {uid: 'uid-A'},
      'Europe/Prague',
      'first_drinks',
    );
    expect(onStarted).toHaveBeenCalledWith(NEW_SESSION);
    expect(DS.navigateToOngoingSessionScreen).toHaveBeenCalledTimes(1);
  });

  it('only opens the one that is on already, loaded sessions or not', async () => {
    mockLiveSession = {id: 'live', ongoing: true};
    mockSessions = undefined;

    expect(await startLive()).toBe(true);

    expect(mockedStart).not.toHaveBeenCalled();
    expect(onStarted).not.toHaveBeenCalled();
    expect(DS.navigateToOngoingSessionScreen).toHaveBeenCalledTimes(1);
  });

  it('starts a new one while the user is leaving the live one', async () => {
    mockLiveSession = {id: 'live', ongoing: true};
    mockIsLeaving = true;

    await startLive();

    expect(mockedStart).toHaveBeenCalledTimes(1);
  });

  it('starts none before the sessions have loaded', async () => {
    mockSessions = undefined;

    expect(await startLive()).toBe(false);

    expect(showAlert).toHaveBeenCalledTimes(1);
    expect(mockedStart).not.toHaveBeenCalled();
    expect(App.setLoadingText).not.toHaveBeenCalled();
  });

  it('says so when it fails, and opens nothing', async () => {
    const error = new Error('no');
    mockedStart.mockRejectedValue(error);

    expect(await startLive()).toBe(false);

    expect(ErrorUtils.raiseAppError).toHaveBeenCalledWith(
      ERRORS.SESSION.START_FAILED,
      error,
    );
    expect(onStarted).not.toHaveBeenCalled();
    expect(DS.navigateToOngoingSessionScreen).not.toHaveBeenCalled();
    expect(App.setLoadingText).toHaveBeenLastCalledWith(null);
  });
});

describe('createEditDrinkingSession', () => {
  it('opens the new session on its date', async () => {
    mockedCreate.mockResolvedValue({...NEW_SESSION, id: 'past'});

    await createEdit();

    expect(mockedCreate).toHaveBeenCalledWith(
      {uid: 'uid-A'},
      new Date('2026-12-10T00:00:00+01:00'),
      'Europe/Prague',
      'plus_other_day',
    );
    expect(Navigation.navigate).toHaveBeenCalledWith(
      expect.stringContaining('past'),
    );
    expect(App.setLoadingText).toHaveBeenLastCalledWith(null);
  });

  it('cleans up after itself when it fails', async () => {
    mockedCreate.mockRejectedValue(new Error('no'));

    await createEdit();

    expect(DS.setIsCreatingNewSession).toHaveBeenLastCalledWith(false);
    expect(ErrorUtils.raiseAppError).toHaveBeenCalledTimes(1);
    expect(App.setLoadingText).toHaveBeenLastCalledWith(null);
    expect(Navigation.navigate).not.toHaveBeenCalled();
  });

  it('creates none before the sessions have loaded', async () => {
    mockSessions = undefined;

    await createEdit();

    expect(showAlert).toHaveBeenCalledTimes(1);
    expect(mockedCreate).not.toHaveBeenCalled();
  });
});
