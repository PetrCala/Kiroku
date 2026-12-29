/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * `useLiveSessionColdStart` on real Onyx. Android can start the root again while
 * the JS keeps running, and the live session may have ended before that. The
 * splash must not wait for one that isn't there. The other cases are in
 * useLiveSessionColdStart.test.tsx, which fakes Onyx.
 */
import {act, renderHook} from '@testing-library/react-native';
import {Linking} from 'react-native';
import Onyx from 'react-native-onyx';
import useLiveSessionColdStart from '@hooks/useLiveSessionColdStart';
import ONYXKEYS from '@src/ONYXKEYS';
import {SAMPLE_NIGHTS} from '../../utils/morningRecapNights';
import waitForBatchedUpdates from '../../utils/waitForBatchedUpdates';

const mockNavigate = jest.fn();
const mockUserData = {profile: {username_chosen: true}};

jest.mock('@context/global/SplashScreenStateContext', () => ({
  useSplashScreenStateContext: () => ({splashScreenState: 'visible'}),
}));
jest.mock('@libs/Log', () => ({
  __esModule: true,
  default: {info: jest.fn(), warn: jest.fn()},
}));
jest.mock('@libs/Navigation/isRecapNightOnColdStart', () => ({
  __esModule: true,
  default: () => Promise.resolve(false),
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
  useIsLeavingLiveSession: () => false,
}));

const settle = () => act(async () => waitForBatchedUpdates());

it('settles on Home when the live session ended before the root started again', async () => {
  jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(null);
  Onyx.init({keys: ONYXKEYS});
  // Actions follow the live session for as long as the JS runs.
  const action = Onyx.connectWithoutView({
    key: ONYXKEYS.ONGOING_SESSION_DATA,
    callback: () => {},
  });
  await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, SAMPLE_NIGHTS.fiveDrinks.night);
  await settle();
  await Onyx.set(ONYXKEYS.ONGOING_SESSION_DATA, null);
  await settle();

  const {result} = renderHook(() => useLiveSessionColdStart());
  await settle();
  await settle();
  expect(result.current).toBe(true);
  expect(mockNavigate).not.toHaveBeenCalled();
  Onyx.disconnect(action);
});
