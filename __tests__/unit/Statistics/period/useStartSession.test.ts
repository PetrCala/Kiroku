/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/** The button of an empty history: one session per person, however it's pressed. */
import {act, renderHook} from '@testing-library/react-native';
import useStartSession from '@screens/Statistics/period/useStartSession';

let mockLiveSession: {ongoing: boolean} | undefined;
let mockIsLeaving = false;
const mockStart = jest.fn();
const mockOpen = jest.fn();
const mockRaise = jest.fn();
const mockSetLoadingText = jest.fn();

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  default: {},
  useOnyx: () => [mockLiveSession],
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'me'}}}),
}));
jest.mock('@components/Alert', () => jest.fn());
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@libs/DrinkingSessionUtils', () => ({}));
jest.mock('@libs/Navigation/Navigation', () => ({}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  useIsLeavingLiveSession: () => mockIsLeaving,
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({translate: (key: string) => key}),
}));
jest.mock('@libs/DateUtils', () => ({
  __esModule: true,
  default: {getCurrentTimezone: () => 'Asia/Tokyo'},
}));
jest.mock('@libs/ErrorUtils', () => ({
  raiseAppError: (...params: unknown[]) => {
    mockRaise(...params);
  },
}));
jest.mock('@userActions/App', () => ({
  setLoadingText: (text: string | null) => {
    mockSetLoadingText(text);
    return Promise.resolve();
  },
}));
jest.mock('@userActions/DrinkingSession', () => ({
  startLiveDrinkingSession: (...params: unknown[]) =>
    mockStart(...params) as Promise<string>,
  navigateToOngoingSessionScreen: () => {
    mockOpen();
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockLiveSession = undefined;
  mockIsLeaving = false;
  mockStart.mockResolvedValue('new');
});

it('starts one session for two quick presses', async () => {
  const {result} = renderHook(() => useStartSession());
  await act(async () => {
    await Promise.all([result.current(), result.current()]);
  });
  expect(mockStart).toHaveBeenCalledTimes(1);
  expect(mockStart).toHaveBeenCalledWith(
    {uid: 'me'},
    'Asia/Tokyo',
    'statistics',
  );
  expect(mockOpen).toHaveBeenCalledTimes(1);
});

it('goes back to the session that is running', async () => {
  mockLiveSession = {ongoing: true};
  const {result} = renderHook(() => useStartSession());
  await act(() => result.current());
  expect(mockStart).not.toHaveBeenCalled();
  expect(mockOpen).toHaveBeenCalledTimes(1);
});

it('starts a new one while the shared session is being left', async () => {
  mockLiveSession = {ongoing: true};
  mockIsLeaving = true;
  const {result} = renderHook(() => useStartSession());
  await act(() => result.current());
  expect(mockStart).toHaveBeenCalledTimes(1);
});

it('can be pressed again after a failure', async () => {
  mockStart.mockRejectedValueOnce(new Error('no'));
  const {result} = renderHook(() => useStartSession());
  await act(() => result.current());
  expect(mockRaise).toHaveBeenCalledTimes(1);
  expect(mockSetLoadingText).toHaveBeenLastCalledWith(null);
  await act(() => result.current());
  expect(mockStart).toHaveBeenCalledTimes(2);
  expect(mockOpen).toHaveBeenCalledTimes(1);
});
