/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * `useSessionReplay` while the device hasn't yet said what it remembers
 * (docs/session-replay.md, 3): the switch in Preferences and the list of
 * played sessions are read from storage, and whether the night plays is
 * settled before it starts. Until both are read the block stays empty and
 * nothing begins; if they aren't read in time the page opens settled. Full
 * and then empty never shows.
 *
 * Storage answers here when a test says so.
 */
import {act, renderHook} from '@testing-library/react-native';
import type React from 'react';
import Onyx from 'react-native-onyx';
import type * as OnyxModule from 'react-native-onyx';
import type * as Reanimated from 'react-native-reanimated';
import useSessionReplay from '@hooks/useSessionReplay';
import type {UseSessionReplayParams} from '@hooks/useSessionReplay';
import * as FeatureFlags from '@libs/FeatureFlags';
import {getFeedItemId} from '@libs/SessionFeed';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {SessionReplayPlayed} from '@src/types/onyx';
import {beers, OWNER} from '../utils/sessionNights';
import settleTurns from '../utils/settleTurns';

type StoredRead<TValue> = {
  value: TValue | undefined;
  status: 'loading' | 'loaded';
};

/** What storage has said so far about the two things the device keeps. */
const mockStorage: {
  autoplay: StoredRead<boolean>;
  played: StoredRead<SessionReplayPlayed>;
  listeners: Set<() => void>;
  version: number;
} = {
  autoplay: {value: undefined, status: 'loading'},
  played: {value: undefined, status: 'loading'},
  listeners: new Set(),
  version: 0,
};

jest.mock('react-native-onyx', () => {
  const {useSyncExternalStore} = jest.requireActual<typeof React>('react');
  const onyx = jest.requireActual<typeof OnyxModule>('react-native-onyx');
  const keys = jest.requireActual<{default: typeof ONYXKEYS}>(
    '@src/ONYXKEYS',
  ).default;
  const subscribe = (listener: () => void) => {
    mockStorage.listeners.add(listener);
    return () => {
      mockStorage.listeners.delete(listener);
    };
  };
  return {
    ...onyx,
    __esModule: true,
    default: onyx.default,
    // The two keys of the replay answer when the test says. Every other key
    // is Onyx's own.
    useOnyx: (key: string, options?: unknown) => {
      useSyncExternalStore(subscribe, () => mockStorage.version);
      if (key === keys.SESSION_REPLAY_AUTOPLAY) {
        const {value, status} = mockStorage.autoplay;
        return [value, {status}];
      }
      if (key === keys.SESSION_REPLAY_PLAYED) {
        const {value, status} = mockStorage.played;
        return [value, {status}];
      }
      return (onyx.useOnyx as (...args: unknown[]) => unknown)(key, options);
    },
  };
});

// What the hook remembers is looked at where it's handed over. A write that
// starts under the stopped clock of some tests here would never end.
const mockMarkPlayed = jest.fn();
jest.mock('@userActions/SessionReplay', () => ({
  markSessionReplayPlayed: (...args: unknown[]) => {
    mockMarkPlayed(...args);
  },
}));

/** How many plays the clock was started for. */
let mockPlayCount = 0;

jest.mock('react-native-reanimated', () => {
  const {useRef} = jest.requireActual<typeof React>('react');
  const reanimated = jest.requireActual<typeof Reanimated>(
    'react-native-reanimated/mock',
  );
  return {
    ...reanimated,
    // The library's mock hands out a new shared value on every render.
    useSharedValue: (initial: unknown) =>
      useRef(reanimated.useSharedValue(initial)).current,
    useReducedMotion: () => false,
    // Held at the start: these tests are over before a play would end.
    withTiming: () => {
      mockPlayCount += 1;
      return 0;
    },
  };
});

const ME = 'me';
const SESSION_ID = 'session-1';
const ITEM_ID = getFeedItemId(OWNER, SESSION_ID);
const THREE = beers(3);
/** Where the clock of a block at rest stands: past the end of any play. */
const REST = CONST.SESSION_REPLAY.PLAY_MAX;
/** How long a page waits for storage before it opens settled. */
const DEADLINE = CONST.SCREEN_TRANSITION_END_TIMEOUT;

/** Storage answers: the switch, the list of played sessions, or both. */
function answer(
  read: Partial<{
    autoplay: boolean | undefined;
    played: SessionReplayPlayed | undefined;
  }>,
) {
  act(() => {
    if ('autoplay' in read) {
      mockStorage.autoplay = {value: read.autoplay, status: 'loaded'};
    }
    if ('played' in read) {
      mockStorage.played = {value: read.played, status: 'loaded'};
    }
    mockStorage.version += 1;
    mockStorage.listeners.forEach(listener => listener());
  });
}

/** Both answer, and nothing was ever stored: a fresh install. */
const answerEmpty = () => answer({autoplay: undefined, played: undefined});

type Props = Pick<UseSessionReplayParams, 'isReady'>;

function render(isReady = true) {
  return renderHook(
    (props: Props) =>
      useSessionReplay({
        sessionId: SESSION_ID,
        ownerID: OWNER,
        numbers: THREE,
        isReady: props.isReady,
      }),
    {initialProps: {isReady}},
  );
}

type View = ReturnType<typeof render>;

/** The block is drawn empty, and nothing has started. */
function expectHeldEmpty(view: View) {
  expect(view.result.current.drive?.time.get()).toBe(0);
  expect(view.result.current.isPlaying).toBe(true);
  expect(mockPlayCount).toBe(0);
}

/** The block is drawn full, and nothing runs or waits. */
function expectAtRest(view: View) {
  expect(view.result.current.drive?.time.get()).toBe(REST);
  expect(view.result.current.isPlaying).toBe(false);
}

beforeAll(() => Onyx.init({keys: ONYXKEYS}));

beforeEach(async () => {
  mockPlayCount = 0;
  mockMarkPlayed.mockClear();
  mockStorage.autoplay = {value: undefined, status: 'loading'};
  mockStorage.played = {value: undefined, status: 'loading'};
  mockStorage.listeners.clear();
  await act(async () => {
    await Onyx.clear();
    await Onyx.multiSet({
      [ONYXKEYS.CONFIG]: {
        app_settings: {},
        maintenance: {maintenance_mode: false},
        feature_flags: {SESSION_REPLAY: true},
      },
    });
  });
  act(() => {
    FeatureFlags.setAccountID(ME);
  });
  await settleTurns(3);
});

afterEach(() => {
  jest.useRealTimers();
  act(() => {
    FeatureFlags.setAccountID(null);
  });
});

describe('while storage is still being read', () => {
  it('holds the block empty and starts nothing, though the page is in', () => {
    const view = render();

    expectHeldEmpty(view);
    expect(view.result.current.canReplay).toBe(true);
  });

  it('goes on holding while only the switch has been read', () => {
    const view = render();

    answer({autoplay: undefined});

    expectHeldEmpty(view);
  });

  it('goes on holding while only the list of played sessions has been read', () => {
    const view = render();

    answer({played: undefined});

    expectHeldEmpty(view);
  });

  it('goes on holding until it knows whose list it is', () => {
    act(() => {
      // Sign-in hasn't said yet who this is.
      FeatureFlags.setAccountID(undefined as unknown as null);
    });
    const view = render();

    answerEmpty();

    expectHeldEmpty(view);

    act(() => {
      FeatureFlags.setAccountID(ME);
    });

    expect(mockPlayCount).toBe(1);
  });

  it('settles on a touch, as it does while the page arrives', () => {
    const view = render();

    act(() => view.result.current.finish());

    expectAtRest(view);

    answerEmpty();

    expectAtRest(view);
    expect(mockPlayCount).toBe(0);
  });
});

describe('once storage has been read', () => {
  it('plays a session this device has not played, and remembers it from then', () => {
    const view = render();
    expect(mockMarkPlayed).not.toHaveBeenCalled();

    answerEmpty();

    expect(mockPlayCount).toBe(1);
    expect(view.result.current.isPlaying).toBe(true);
    expect(mockMarkPlayed).toHaveBeenCalledWith(ME, ITEM_ID);
  });

  it('waits for the page as well', () => {
    const view = render(false);
    answerEmpty();

    expectHeldEmpty(view);

    view.rerender({isReady: true});

    expect(mockPlayCount).toBe(1);
  });

  it('rests without a play when the session was played before: empty, then full', () => {
    const view = render();
    const held = view.result.current.drive;
    expectHeldEmpty(view);

    answer({autoplay: undefined, played: {[ME]: {[ITEM_ID]: 1}}});

    expectAtRest(view);
    // The views that drew it empty draw it full.
    expect(view.result.current.drive?.time).toBe(held?.time);
    expect(mockPlayCount).toBe(0);
    expect(view.result.current.canReplay).toBe(true);
  });

  it('rests without a play when the switch turns out to be off', () => {
    const view = render();
    expectHeldEmpty(view);

    answer({autoplay: false, played: undefined});

    expect(view.result.current.isPlaying).toBe(false);
    expect(view.result.current.canReplay).toBe(false);
    // Nothing to draw a play from: the block is the one a card draws, full.
    expect(view.result.current.drive).toBeUndefined();
    expect(mockPlayCount).toBe(0);
  });

  it('plays for this user a session only another user of the device has played', () => {
    render();

    answer({autoplay: true, played: {somebodyElse: {[ITEM_ID]: 1}}});

    expect(mockPlayCount).toBe(1);
  });
});

describe('when storage is not read in time', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  it('goes on holding until the wait has run out', () => {
    const view = render();

    act(() => {
      jest.advanceTimersByTime(DEADLINE - 1);
    });

    expectHeldEmpty(view);
  });

  it('opens settled, without a play', () => {
    const view = render();

    act(() => {
      jest.advanceTimersByTime(DEADLINE);
    });

    expectAtRest(view);
    expect(mockPlayCount).toBe(0);
    // It never played, so the next time the page opens it may.
    expect(mockMarkPlayed).not.toHaveBeenCalled();
  });

  it('never empties the settled block when storage answers late', () => {
    const view = render();
    act(() => {
      jest.advanceTimersByTime(DEADLINE);
    });

    answerEmpty();
    act(() => {
      jest.advanceTimersByTime(DEADLINE);
    });

    expectAtRest(view);
    expect(mockPlayCount).toBe(0);
  });

  it('still plays on a tap on the number once storage has answered', () => {
    const view = render();
    act(() => {
      jest.advanceTimersByTime(DEADLINE);
    });
    answerEmpty();

    act(() => view.result.current.replay());

    expect(mockPlayCount).toBe(1);
    expect(view.result.current.drive?.time.get()).toBe(0);
  });

  it('plays as usual when storage answers just before the wait runs out', () => {
    const view = render();
    act(() => {
      jest.advanceTimersByTime(DEADLINE - 1);
    });

    answerEmpty();

    expect(mockPlayCount).toBe(1);

    // The wait running out afterwards changes nothing.
    act(() => {
      jest.advanceTimersByTime(DEADLINE);
    });
    expect(mockPlayCount).toBe(1);
    expect(view.result.current.isPlaying).toBe(true);
  });

  it('holds past the wait for a page that is slow to come in, with storage read', () => {
    const view = render(false);
    answerEmpty();

    act(() => {
      jest.advanceTimersByTime(DEADLINE * 3);
    });

    // Only unread storage settles a page. Its arrival has a wait of its own.
    expectHeldEmpty(view);

    view.rerender({isReady: true});
    expect(mockPlayCount).toBe(1);
  });
});
