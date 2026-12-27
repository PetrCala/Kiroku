/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what a refusal left */

/**
 * When the user is told about the writes the server refused, on real Onyx. How
 * a refused write leaves its record is `RefusedWrites.test.ts`.
 */
import {act, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import mockStorage from 'react-native-onyx/dist/storage/__mocks__';
import RefusedWriteAlert from '@components/RefusedWriteAlert';
import CONST from '@src/CONST';
import ERRORS from '@src/ERRORS';
import type {ErrorKey} from '@src/ERRORS';
import NAVIGATORS from '@src/NAVIGATORS';
import ONYXKEYS from '@src/ONYXKEYS';
import SCREENS from '@src/SCREENS';
import type {RefusedWriteList} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

const mockShowAlert = jest.fn();
jest.mock('@components/Alert', () => ({
  __esModule: true,
  default: (title: string, message: string): void => {
    mockShowAlert(title, message);
  },
}));
jest.mock('@libs/Localize', () => ({translateLocal: (key: string) => key}));

type Route = {
  name: string;
  params?: Record<string, unknown>;
  state?: {routes: Route[]};
};

let mockTopRoute: Route | undefined;
const mockNavigationListeners = new Set<() => void>();
jest.mock('@libs/Navigation/navigationRef', () => ({
  __esModule: true,
  default: {
    isReady: () => !!mockTopRoute,
    getRootState: () => ({routes: [mockTopRoute]}),
    addListener: (_type: string, listener: () => void) => {
      mockNavigationListeners.add(listener);
      return () => mockNavigationListeners.delete(listener);
    },
  },
}));

let mockIsVisible = true;
const mockVisibilityListeners = new Set<() => void>();
jest.mock('@libs/Visibility', () => ({
  __esModule: true,
  default: {
    isVisible: () => mockIsVisible,
    onVisibilityChange: (listener: () => void) => {
      mockVisibilityListeners.add(listener);
      return () => mockVisibilityListeners.delete(listener);
    },
  },
}));

let mockSplashScreenState: string;
jest.mock('@context/global/SplashScreenStateContext', () => ({
  useSplashScreenStateContext: () => ({
    splashScreenState: mockSplashScreenState,
  }),
}));

const {DELETE_FAILED, CHANGE_FAILED} = ERRORS.SESSION;
const HOUR_MS = 60 * 60 * 1000;

const TABS: Route = {name: NAVIGATORS.BOTTOM_TAB_NAVIGATOR};
const {LIVE, EDIT, SUMMARY, SESSION_NOTE_SCREEN} = SCREENS.DRINKING_SESSION;

/** The session panel, with these screens in it, the top one last. */
const sessionPanel = (...screens: string[]): Route => ({
  name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
  state: {
    routes: [
      {
        name: SCREENS.RIGHT_MODAL.DRINKING_SESSION,
        state: {routes: screens.map(name => ({name}))},
      },
    ],
  },
});

/** The same while it is only just opening, and nothing in it has mounted. */
const openingSessionPanel = (name: string): Route => ({
  name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
  params: {
    screen: SCREENS.RIGHT_MODAL.DRINKING_SESSION,
    params: {screen: name},
  },
});

const realSetTimeout = setTimeout;

/** Lets Onyx store and pass on what was written, without the clock moving. */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    // eslint-disable-next-line no-await-in-loop -- sequential tick flush
    await act(async () => {
      jest.advanceTimersByTime(0);
      await new Promise<void>(resolve => {
        realSetTimeout(resolve, 0);
      });
    });
  }
}

async function wait(ms: number): Promise<void> {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
  await settle();
}

let lastRequestID = 0;
async function refuse(error: ErrorKey, age = 0): Promise<void> {
  lastRequestID++;
  Onyx.merge(ONYXKEYS.REFUSED_WRITES, {
    [lastRequestID]: {error, at: Date.now() - age},
  });
  await settle();
}

async function goTo(route: Route | undefined): Promise<void> {
  mockTopRoute = route;
  act(() => mockNavigationListeners.forEach(listener => listener()));
  await settle();
}

async function setVisible(isVisible: boolean): Promise<void> {
  mockIsVisible = isVisible;
  act(() => mockVisibilityListeners.forEach(listener => listener()));
  await settle();
}

async function mount(): Promise<void> {
  render(<RefusedWriteAlert />);
  await settle();
}

/** What storage holds right now, which is what a reload would find. */
function storedRecords(): RefusedWriteList {
  const store = mockStorage.getMockStore() as Record<string, unknown>;
  return (store[ONYXKEYS.REFUSED_WRITES] ?? {}) as RefusedWriteList;
}

const alerts = () =>
  mockShowAlert.mock.calls.map(([title]: [string, string]) => title);

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.useFakeTimers();
  mockShowAlert.mockReset();
  mockTopRoute = TABS;
  mockIsVisible = true;
  mockSplashScreenState = CONST.BOOT_SPLASH_STATE.HIDDEN;
  Onyx.clear();
  await settle();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('RefusedWriteAlert', () => {
  it('says what was refused, a second later', async () => {
    await mount();
    await refuse(DELETE_FAILED);
    await wait(900);
    expect(mockShowAlert).not.toHaveBeenCalled();

    await wait(100);
    expect(mockShowAlert.mock.calls).toEqual([
      [
        'errors.session.deleteFailed.title',
        'errors.session.deleteFailed.message',
      ],
    ]);
  });

  it('gives one alert for a burst, once it is over', async () => {
    await mount();
    await refuse(DELETE_FAILED);
    await wait(700);
    await refuse(DELETE_FAILED);
    await wait(700);
    await refuse(DELETE_FAILED);
    await wait(700);
    expect(mockShowAlert).not.toHaveBeenCalled();

    await wait(300);
    expect(alerts()).toEqual(['errors.session.deleteFailed.title']);
  });

  it('gives the general alert for a mix', async () => {
    await mount();
    await refuse(DELETE_FAILED);
    await refuse(CHANGE_FAILED);
    await wait(1000);
    expect(alerts()).toEqual(['errors.changesNotSaved.title']);
  });

  it('forgets the refusals before it shows the alert, and shows it once', async () => {
    let storedAtAlert: RefusedWriteList | undefined;
    mockShowAlert.mockImplementation(() => {
      storedAtAlert = {...storedRecords()};
    });
    await mount();
    await refuse(DELETE_FAILED);
    expect(Object.keys(storedRecords())).toHaveLength(1);
    await wait(1000);
    expect(storedAtAlert).toEqual({});

    // Neither time, nor moving around, nor another launch brings it back.
    await wait(5000);
    await goTo({name: SCREENS.DAY_OVERVIEW.ROOT});
    await setVisible(false);
    await setVisible(true);
    screen.unmount();
    await mount();
    await wait(5000);
    expect(mockShowAlert).toHaveBeenCalledTimes(1);
  });

  it('tells about a later refusal on its own', async () => {
    await mount();
    await refuse(DELETE_FAILED);
    await wait(1000);
    await refuse(CHANGE_FAILED);
    await wait(1000);
    expect(alerts()).toEqual([
      'errors.session.deleteFailed.title',
      'errors.session.changeFailed.title',
    ]);
  });

  it('tells about a refusal left by an earlier run', async () => {
    await refuse(DELETE_FAILED, HOUR_MS);
    await mount();
    await wait(1000);
    expect(alerts()).toEqual(['errors.session.deleteFailed.title']);
  });

  it('drops one older than a day without a word', async () => {
    await refuse(DELETE_FAILED, 25 * HOUR_MS);
    await mount();
    await wait(1000);
    expect(mockShowAlert).not.toHaveBeenCalled();
    expect(storedRecords()).toEqual({});
  });

  it('leaves an old one out of what it says about a new one', async () => {
    await refuse(DELETE_FAILED, 25 * HOUR_MS);
    await refuse(CHANGE_FAILED);
    await mount();
    await wait(1000);
    expect(alerts()).toEqual(['errors.session.changeFailed.title']);
  });

  it.each<[string, Route | undefined]>([
    ['the live session', sessionPanel(LIVE)],
    ['a live session that is opening', openingSessionPanel(LIVE)],
    [
      'a screen opened from the live session',
      sessionPanel(LIVE, SESSION_NOTE_SCREEN),
    ],
    ['the edit of a session', sessionPanel(EDIT)],
    ['the edit opened from the summary', sessionPanel(SUMMARY, EDIT)],
    ['the onboarding', {name: NAVIGATORS.ONBOARDING_MODAL_NAVIGATOR}],
    ['the morning recap', {name: SCREENS.RECAP}],
    ['the test of it', {name: SCREENS.RECAP_PREVIEW}],
    ['the start of the navigation', undefined],
  ])('waits through %s, and shows after', async (_, route) => {
    mockTopRoute = route;
    await mount();
    await refuse(DELETE_FAILED);
    await wait(5000);
    expect(mockShowAlert).not.toHaveBeenCalled();
    expect(Object.keys(storedRecords())).toHaveLength(1);

    await goTo(TABS);
    await wait(1000);
    expect(alerts()).toEqual(['errors.session.deleteFailed.title']);
  });

  it('does not show when a session is opened in the last moment', async () => {
    await mount();
    await refuse(DELETE_FAILED);
    await wait(900);
    await goTo(openingSessionPanel(LIVE));
    await wait(5000);
    expect(mockShowAlert).not.toHaveBeenCalled();
  });

  it('shows on the summary a session ends on', async () => {
    mockTopRoute = sessionPanel(LIVE);
    await mount();
    await refuse(DELETE_FAILED);
    await wait(5000);
    expect(mockShowAlert).not.toHaveBeenCalled();

    await goTo(sessionPanel(SUMMARY));
    await wait(1000);
    expect(alerts()).toEqual(['errors.session.deleteFailed.title']);
  });

  it.each<[string, Route]>([
    [
      'a screen opened from the summary',
      sessionPanel(SUMMARY, SESSION_NOTE_SCREEN),
    ],
    ['a summary that is opening', openingSessionPanel(SUMMARY)],
    [
      'the settings',
      {
        name: NAVIGATORS.RIGHT_MODAL_NAVIGATOR,
        state: {routes: [{name: SCREENS.RIGHT_MODAL.SETTINGS}]},
      },
    ],
  ])('shows on %s', async (_, route) => {
    mockTopRoute = route;
    await mount();
    await refuse(DELETE_FAILED);
    await wait(1000);
    expect(mockShowAlert).toHaveBeenCalledTimes(1);
  });

  it('waits while the app is hidden', async () => {
    await mount();
    await setVisible(false);
    await refuse(DELETE_FAILED);
    await wait(5000);
    expect(mockShowAlert).not.toHaveBeenCalled();
    expect(Object.keys(storedRecords())).toHaveLength(1);

    await setVisible(true);
    await wait(1000);
    expect(mockShowAlert).toHaveBeenCalledTimes(1);
  });

  it('waits for the boot splash to go', async () => {
    mockSplashScreenState = CONST.BOOT_SPLASH_STATE.VISIBLE;
    await mount();
    await refuse(DELETE_FAILED);
    await wait(5000);
    expect(mockShowAlert).not.toHaveBeenCalled();

    mockSplashScreenState = CONST.BOOT_SPLASH_STATE.HIDDEN;
    screen.rerender(<RefusedWriteAlert />);
    await wait(1000);
    expect(mockShowAlert).toHaveBeenCalledTimes(1);
  });
});
