/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Where a cold start with a live session lands (`useLiveSessionColdStart`), as
 * far as the morning recap changes it. The route itself is in
 * getColdStartLiveSessionRoute.test.ts.
 */
import {act, renderHook} from '@testing-library/react-native';
import React from 'react';
import {Linking} from 'react-native';
import type useLiveSessionColdStartType from '@hooks/useLiveSessionColdStart';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession} from '@src/types/onyx';
import {SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

const {night, sessionId} = SAMPLE_NIGHTS.fiveDrinks;
const LIVE_ROUTE = ROUTES.DRINKING_SESSION_LIVE.getRoute(sessionId);

const mockNavigate = jest.fn();
const mockIsRecapNight = jest.fn<Promise<boolean>, [unknown]>();
const mockSession = night;
const mockUserData = {profile: {username_chosen: true}};
const mockStay = {isLeaving: false};

jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [mockSession, {status: 'loaded'}],
}));
// It goes by real Onyx, which this fakes. useLiveSessionColdStartEmptied.test.ts
// has that one.
jest.mock('@hooks/useHasReadOnyx', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@context/global/SplashScreenStateContext', () => ({
  useSplashScreenStateContext: () => ({splashScreenState: 'visible'}),
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn()},
}));
jest.mock('@libs/Navigation/isRecapNightOnColdStart', () => ({
  __esModule: true,
  default: (session: unknown) => mockIsRecapNight(session),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    waitForProtectedRoutes: () => Promise.resolve(),
    getActiveRoute: () => '',
    navigate: (route: string) => {
      mockNavigate(route);
    },
  },
}));
jest.mock('@userActions/PushNotification', () => ({
  getInitialNotificationRoute: () => Promise.resolve(undefined),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => mockUserData,
}));
jest.mock('@hooks/useIsLeavingSession', () => ({
  useIsLeavingLiveSession: () => mockStay.isLeaving,
}));

/** The hook of an app that has just been started: it decides once. */
async function launch() {
  jest.resetModules();
  jest.doMock('react', () => React);
  const useLiveSessionColdStart = jest.requireActual<{
    default: typeof useLiveSessionColdStartType;
  }>('@hooks/useLiveSessionColdStart').default;
  const view = renderHook(() => useLiveSessionColdStart());
  await act(async () => {
    await new Promise(resolve => {
      setTimeout(resolve, 50);
    });
  });
  return view;
}

beforeEach(() => {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  mockNavigate.mockReset();
  mockIsRecapNight.mockReset().mockResolvedValue(false);
  mockStay.isLeaving = false;
});

it('opens the live session when it is no night for the recap', async () => {
  const {result} = await launch();
  expect(mockNavigate).toHaveBeenCalledWith(LIVE_ROUTE);
  expect(result.current).toBe(true);
  // It was asked about the very session.
  expect(mockIsRecapNight.mock.calls).toEqual([[night as DrinkingSession]]);
});

it('stays on Home for a night the recap is for', async () => {
  mockIsRecapNight.mockResolvedValue(true);
  const {result} = await launch();
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(result.current).toBe(true);
});

it('keeps the splash up until it is known', async () => {
  let tell: (isNight: boolean) => void = () => {};
  mockIsRecapNight.mockReturnValue(
    new Promise(resolve => {
      tell = resolve;
    }),
  );
  const {result} = await launch();
  expect(result.current).toBe(false);
  await act(() => {
    tell(true);
    return Promise.resolve();
  });
  await act(() => Promise.resolve());
  expect(result.current).toBe(true);
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('stays on Home for a session the user is leaving, as before', async () => {
  mockStay.isLeaving = true;
  await launch();
  expect(mockNavigate).not.toHaveBeenCalled();
});
