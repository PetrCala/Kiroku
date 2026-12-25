/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

import {act, renderHook} from '@testing-library/react-native';
import {useOnyx} from 'react-native-onyx';
import type * as RNOnyx from 'react-native-onyx';
import useAutoUpdateTimezone from '@hooks/useAutoUpdateTimezone';
import useCurrentUserData from '@hooks/useCurrentUserData';
import {getDeviceTimezone} from '@libs/TimezoneUtils';
import type * as TimezoneUtilsModule from '@libs/TimezoneUtils';
import ONYXKEYS from '@src/ONYXKEYS';
import type {SelectedTimezone, Timezone} from '@src/types/onyx/UserData';
import * as UserData from '@userActions/UserData';

// The latest foreground callback registered by the hook, captured so a test can
// simulate the app returning to the foreground.
// eslint-disable-next-line no-var, vars-on-top, @typescript-eslint/init-declarations
var mockFocusCallback: (() => void) | undefined;

jest.mock('@hooks/useAppFocusEvent', () => ({
  __esModule: true,
  default: (callback: () => void) => {
    mockFocusCallback = callback;
  },
}));

jest.mock('react-native-onyx', () => ({
  ...jest.requireActual<typeof RNOnyx>('react-native-onyx'),
  useOnyx: jest.fn(),
}));

jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@userActions/UserData', () => ({
  updateAutomaticTimezone: jest.fn(),
}));

jest.mock('@libs/TimezoneUtils', () => ({
  ...jest.requireActual<typeof TimezoneUtilsModule>('@libs/TimezoneUtils'),
  getDeviceTimezone: jest.fn(),
}));

const mockedUseCurrentUserData = jest.mocked(useCurrentUserData);
const mockedUseOnyx = jest.mocked(useOnyx);
const mockedUpdate = jest.mocked(UserData.updateAutomaticTimezone);
const mockedGetDeviceTimezone = jest.mocked(getDeviceTimezone);

const PRAGUE: Timezone = {automatic: true, selected: 'Europe/Prague'};
const NEW_YORK: Timezone = {automatic: true, selected: 'America/New_York'};

function setDevice(timezone: SelectedTimezone) {
  mockedGetDeviceTimezone.mockReturnValue(timezone);
}

function setStored(timezone: Timezone | undefined) {
  mockedUseCurrentUserData.mockReturnValue({
    userID: 'uid-A',
    ...(timezone && {timezone}),
  } as unknown as ReturnType<typeof useCurrentUserData>);
}

function setAppOpenAnswered(hasAnswered: boolean | undefined) {
  mockedUseOnyx.mockImplementation(((key: string) => [
    key === ONYXKEYS.USER_DATA_HYDRATED ? hasAnswered : undefined,
    {status: 'loaded'},
  ]) as unknown as typeof useOnyx);
}

/** The app on one device. `receive` is a new stored value reaching it. */
function openApp() {
  const {rerender} = renderHook(() => useAutoUpdateTimezone());
  return {
    answerAppOpen: () => {
      setAppOpenAnswered(true);
      rerender({});
    },
    receive: (timezone: Timezone | undefined) => {
      setStored(timezone);
      rerender({});
    },
    bringToFront: () => act(() => mockFocusCallback?.()),
  };
}

describe('useAutoUpdateTimezone', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFocusCallback = undefined;
    setAppOpenAnswered(true);
  });

  describe('when the app opens', () => {
    it('stores the device timezone as automatic when there is none', () => {
      setDevice('Europe/Prague');
      setStored(undefined);
      openApp();
      expect(mockedUpdate.mock.calls).toEqual([[PRAGUE]]);
    });

    it('moves an automatic account to where the device is', () => {
      setDevice('America/New_York');
      setStored(PRAGUE);
      openApp();
      expect(mockedUpdate.mock.calls).toEqual([[NEW_YORK]]);
    });

    it('writes nothing when the device has not moved', () => {
      setDevice('Europe/Prague');
      setStored(PRAGUE);
      openApp();
      expect(mockedUpdate).not.toHaveBeenCalled();
    });

    it('writes nothing when only the spelling differs', () => {
      setDevice('Asia/Kolkata');
      setStored({
        automatic: true,
        selected: 'Asia/Calcutta' as SelectedTimezone,
      });
      openApp();
      expect(mockedUpdate).not.toHaveBeenCalled();
    });

    it('leaves a timezone set by hand alone', () => {
      setDevice('America/New_York');
      setStored({automatic: false, selected: 'Europe/Prague'});
      openApp().bringToFront();
      expect(mockedUpdate).not.toHaveBeenCalled();
    });

    it('waits for the user data, also when it comes to the front', () => {
      setDevice('America/New_York');
      mockedUseCurrentUserData.mockReturnValue({});
      const app = openApp();
      app.bringToFront();
      expect(mockedUpdate).not.toHaveBeenCalled();

      app.receive(PRAGUE);
      expect(mockedUpdate.mock.calls).toEqual([[NEW_YORK]]);
    });
  });

  describe('before app open has answered', () => {
    it.each([undefined, false])('writes nothing while the flag is %p', flag => {
      setAppOpenAnswered(flag);
      setDevice('America/New_York');
      setStored(PRAGUE);
      openApp().bringToFront();
      expect(mockedUpdate).not.toHaveBeenCalled();
    });

    it('does not take half a record for one without a timezone', () => {
      setAppOpenAnswered(false);
      setDevice('America/New_York');
      setStored(undefined);
      const app = openApp();
      app.bringToFront();

      app.receive({automatic: false, selected: 'Europe/Prague'});
      app.answerAppOpen();
      app.bringToFront();
      expect(mockedUpdate).not.toHaveBeenCalled();
    });

    it('does not trust a stored "automatic" that the answer takes back', () => {
      setAppOpenAnswered(false);
      setDevice('America/New_York');
      setStored(PRAGUE);
      const app = openApp();

      app.receive({automatic: false, selected: 'Europe/Prague'});
      app.answerAppOpen();
      expect(mockedUpdate).not.toHaveBeenCalled();
    });

    it('catches up as soon as the answer is there', () => {
      setAppOpenAnswered(false);
      setDevice('America/New_York');
      setStored(PRAGUE);
      const app = openApp();

      app.answerAppOpen();
      expect(mockedUpdate.mock.calls).toEqual([[NEW_YORK]]);
    });
  });

  describe('when the app comes to the front', () => {
    it('picks up each move, also two within five minutes', () => {
      setDevice('Europe/Prague');
      setStored(PRAGUE);
      const app = openApp();

      setDevice('Europe/London');
      app.bringToFront();
      app.receive({automatic: true, selected: 'Europe/London'});

      setDevice('America/New_York');
      app.bringToFront();
      app.receive(NEW_YORK);
      app.bringToFront();

      expect(mockedUpdate.mock.calls).toEqual([
        [{automatic: true, selected: 'Europe/London'}],
        [NEW_YORK],
      ]);
    });

    it('tries a refused write once each time, and never on its own', () => {
      // The action shows the new timezone at once. A refusal puts the old back.
      setDevice('America/New_York');
      setStored(PRAGUE);
      const app = openApp();
      app.receive(NEW_YORK);
      app.receive(PRAGUE);
      expect(mockedUpdate).toHaveBeenCalledTimes(1);

      app.bringToFront();
      app.receive(NEW_YORK);
      app.receive(PRAGUE);
      expect(mockedUpdate).toHaveBeenCalledTimes(2);
    });

    it('does not answer the write of a device in another timezone', () => {
      setDevice('Europe/Prague');
      setStored(PRAGUE);
      const app = openApp();

      app.receive(NEW_YORK);
      expect(mockedUpdate).not.toHaveBeenCalled();

      app.bringToFront();
      app.receive(PRAGUE);
      app.receive(NEW_YORK);
      expect(mockedUpdate.mock.calls).toEqual([[PRAGUE]]);
    });
  });
});
