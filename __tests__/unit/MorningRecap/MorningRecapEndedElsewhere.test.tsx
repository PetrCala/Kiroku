/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys are dictated by the mocked modules */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly to model what the device holds */

/**
 * The night is ended on another device while its recap is open here. The app
 * then empties the live session by itself (`clearLiveBufferOfEndedSession`),
 * right under the recap, which has to go on saying what happened. Or it's
 * joined with others there, and goes on running.
 *
 * The screen, the recap, the actions and Onyx are the real ones, down to the
 * HTTP layer.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Onyx from 'react-native-onyx';
import type {OnyxKey} from 'react-native-onyx';
import type * as Reanimated from 'react-native-reanimated';
import * as DSUtils from '@libs/DrinkingSessionUtils';
import {createDraft, withDrink} from '@libs/MorningRecap';
import Navigation from '@libs/Navigation/Navigation';
import MorningRecapScreen from '@screens/MorningRecap/MorningRecapScreen';
import * as DS from '@userActions/DrinkingSession';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import {buildNight, SAMPLE_NIGHTS} from '../../utils/morningRecapNights';

const {night, now, sessionId, sessions} = SAMPLE_NIGHTS.fiveDrinks;
const mockNow = now;

jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<typeof Reanimated>('react-native-reanimated/mock'),
  __esModule: true,
  useReducedMotion: () => true,
}));

const mockXhr = jest.fn();
jest.mock('@libs/HttpUtils', () => ({
  __esModule: true,
  default: {
    xhr: (command: string, data: Record<string, unknown>): Promise<unknown> =>
      mockXhr(command, data) as Promise<unknown>,
    cancelPendingRequests: jest.fn(),
  },
}));
jest.mock('@libs/FeatureFlags', () => ({
  isEnabled: (flag: string) => flag !== 'DAY_BOUNDARY',
  subscribe: () => () => {},
}));
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: (flag: string) => flag !== 'DAY_BOUNDARY',
}));
jest.mock('@libs/Firebase/FirebaseApp', () => ({
  getFirebaseAuth: () => ({currentUser: {uid: 'recap-user'}}),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'recap-user'}}}),
}));
jest.mock('@libs/ActiveClientManager', () => ({
  isClientTheLeader: () => true,
  isReady: () => true,
}));
jest.mock('@libs/Pusher/pusher', () => ({getPusherSocketID: () => ''}));
jest.mock('@react-native-community/netinfo', () =>
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  require('@react-native-community/netinfo/jest/netinfo-mock'),
);
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn(), resetToHome: jest.fn()},
}));
jest.mock('@libs/MorningRecap', () => ({
  ...jest.requireActual<Record<string, unknown>>('@libs/MorningRecap'),
  __esModule: true,
  getRecapNow: () => mockNow,
}));
jest.mock('@hooks/useLocalize', () => {
  const {default: translate} = jest.requireActual<{
    default: (key: string) => string;
  }>('../../utils/translateEn');
  return {
    __esModule: true,
    default: () => ({translate, preferredLocale: 'en'}),
  };
});
jest.mock('@hooks/useAndroidBackButtonHandler', () => ({
  __esModule: true,
  default: () => {},
}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FullscreenLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@libs/HapticFeedback', () => ({
  __esModule: true,
  default: {press: jest.fn(), longPress: jest.fn()},
}));
jest.mock('@components/MorningRecap/EveningLine', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/MorningRecap/useRecapOpening', () => ({
  __esModule: true,
  default: () => ({}),
}));
// The frame fades, and then runs what comes after. Here it does so at once.
jest.mock('@screens/MorningRecap/MorningRecapFrame', () => {
  const {useEffect} = jest.requireActual<typeof React>('react');
  function Frame({
    exit,
    children,
  }: {
    exit?: {then: () => void};
    children: (size: {width: number; height: number}) => React.ReactNode;
  }) {
    useEffect(() => exit?.then(), [exit]);
    return children({width: 390, height: 763});
  }
  return {__esModule: true, default: Frame};
});

const UID = 'recap-user';

/** Lets the stores, the timers and the screen catch up. */
const settle = () =>
  act(async () => {
    for (let i = 0; i < 12; i++) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise<void>(resolve => {
        setTimeout(resolve, 1);
      });
    }
  });

function read<T>(key: OnyxKey): Promise<T | undefined> {
  return new Promise(resolve => {
    const connection = Onyx.connectWithoutView({
      key,
      callback: value => {
        Onyx.disconnect(connection);
        resolve((value ?? undefined) as T | undefined);
      },
    });
  });
}

const readLive = () => read<DrinkingSession>(ONYXKEYS.ONGOING_SESSION_DATA);

/** What the server's push brings when another device changed the sessions. */
async function hearFromServer(changes: DrinkingSessionList): Promise<void> {
  Onyx.merge(ONYXKEYS.CACHED_DRINKING_SESSIONS, {[UID]: changes});
  await settle();
}

/** The same session, ended at its last drink. */
const ENDED = {
  ongoing: false,
  end_time: Math.max(...Object.values(night.entries ?? {}).map(({ts}) => ts)),
} as DrinkingSession;

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockXhr.mockResolvedValue({jsonCode: 200, onyxData: []});
  await Onyx.clear();
  DSUtils.setLocalSessionCache(ONYXKEYS.ONGOING_SESSION_DATA, sessions.live);
  await Onyx.multiSet({
    [ONYXKEYS.SESSION]: {authToken: 'tok'},
    [ONYXKEYS.CREDENTIALS]: {},
    [ONYXKEYS.PREFERENCES]: {drinks_to_units: {beer: 1, wine: 1}},
    [ONYXKEYS.ONGOING_SESSION_DATA]: sessions.live ?? null,
    [ONYXKEYS.CACHED_DRINKING_SESSIONS]: {[UID]: sessions.stored ?? {}},
    [ONYXKEYS.MORNING_RECAP_DRAFT]: withDrink(createDraft(sessionId), {
      id: 'added-here',
      key: 'wine',
      question: {type: 'after', from: night.start_time},
    }),
  });
  render(<MorningRecapScreen />);
  await settle();
  expect(screen.getByText('Go through the night')).toBeOnTheScreen();
});

it('says so, and goes on saying it once the live session is gone', async () => {
  await hearFromServer({[sessionId]: ENDED});
  // The app has emptied it. The message doesn't need it.
  expect(await readLive()).toBeUndefined();
  expect(screen.getByTestId('recap-ended')).toBeOnTheScreen();
  expect(
    screen.getByText(/Nothing you added here was saved/),
  ).toBeOnTheScreen();
  expect(Navigation.goBack).not.toHaveBeenCalled();
  expect(Navigation.resetToHome).not.toHaveBeenCalled();

  fireEvent.press(screen.getByTestId('recap-ended-close'));
  await settle();
  expect(Navigation.goBack).toHaveBeenCalledTimes(1);
  expect(await read(ONYXKEYS.MORNING_RECAP_DRAFT)).toBeUndefined();
  expect(mockXhr).not.toHaveBeenCalled();
});

it('is still about its own night when another session took over', async () => {
  const tonight = buildNight({id: 'started-later', drinks: ['09:05 beer']});
  await hearFromServer({[sessionId]: ENDED, ...tonight.sessions.stored});
  // What Home does with every new list.
  await act(() =>
    DS.syncLocalLiveSessionData({
      ...tonight.sessions.stored,
      [sessionId]: {...night, ...ENDED},
    }),
  );
  await settle();
  expect((await readLive())?.id).toBe('started-later');
  expect(screen.getByTestId('recap-ended')).toBeOnTheScreen();

  fireEvent.press(screen.getByTestId('recap-open-session'));
  await settle();
  expect(Navigation.resetToHome).toHaveBeenCalledTimes(1);
  expect(Navigation.navigate).toHaveBeenCalledWith(
    ROUTES.DRINKING_SESSION_SUMMARY.getRoute(sessionId),
  );
  expect(mockXhr).not.toHaveBeenCalled();
});

it('says that a joined one goes on, and opens it where it runs', async () => {
  await hearFromServer({[sessionId]: {joined_id: 'joined'} as DrinkingSession});
  expect((await readLive())?.id).toBe(sessionId);
  expect(
    screen.getByText('Others can add drinks to this session now'),
  ).toBeOnTheScreen();
  expect(screen.queryByText(/already ended/)).not.toBeOnTheScreen();

  fireEvent.press(screen.getByTestId('recap-open-session'));
  await settle();
  expect(Navigation.resetToHome).toHaveBeenCalledTimes(1);
  expect(Navigation.navigate).toHaveBeenCalledWith(
    ROUTES.DRINKING_SESSION_LIVE.getRoute(sessionId),
  );
  expect((await readLive())?.ongoing).toBe(true);
  expect(mockXhr).not.toHaveBeenCalled();
});
