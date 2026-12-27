/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */
/* eslint-disable rulesdir/prefer-actions-set-data -- this test seeds Onyx directly, the way app open delivers it */

/**
 * The popup that asks once when the user's day starts (docs/day-boundary.md): it
 * comes up over a free Home, stores the hour on the button and nothing on the
 * cross, and is done for the launch either way. When it's due is in
 * `isDayBoundaryIntroDue.test`, and what the picture holds in
 * `getNightPreview.test`.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import Onyx from 'react-native-onyx';
import DayBoundaryIntro from '@components/DayBoundary/DayBoundaryIntro';
import {markSessionPhotoViewerOpen} from '@components/SessionPhotoViewer/openViewers';
import type * as DayBoundaryPreviewLib from '@libs/DayBoundaryPreview';
import {getMovedSessions} from '@libs/DayBoundaryPreview';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import * as PreferencesActions from '@userActions/Preferences';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import type {
  DayBoundaryIntroClosed,
  DrinkingSession,
  Preferences,
} from '@src/types/onyx';

// Onyx batches updates through react-dom's unstable_batchedUpdates, which is
// undefined in this RN test environment; run the callback synchronously.
jest.mock('react-native-onyx/dist/batch', () => ({
  __esModule: true,
  default: (callback: () => void) => callback(),
}));

let mockIsEnabled = true;
let mockIsReducedMotion = false;
const mockStyles: {current?: ThemeStyles} = {};
jest.mock('@hooks/useFeatureFlag', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
// Worklets' native part can't start here.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-reanimated', () => ({
  ...jest.requireActual<Record<string, unknown>>(
    'react-native-reanimated/mock',
  ),
  useReducedMotion: () => mockIsReducedMotion,
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => mockStyles.current,
}));
jest.mock('@hooks/useLocalize', () => {
  const {default: translate} = jest.requireActual<{default: unknown}>(
    '../utils/translateEn',
  );
  return {
    __esModule: true,
    default: () => ({translate, preferredLocale: 'en'}),
  };
});
jest.mock('@hooks/useToday', () => ({
  __esModule: true,
  default: () => Date.UTC(2026, 11, 14, 12),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowHeight: 812, windowWidth: 375}),
}));
jest.mock('@hooks/useResolvedPalette', () => ({
  __esModule: true,
  default: () =>
    jest.requireActual<{PALETTES: Record<string, unknown>}>(
      '@libs/SessionColorPalettes',
    ).PALETTES.classic,
}));
jest.mock('@components/Pressable', () => {
  const {Pressable} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    PressableWithFeedback: Pressable,
    PressableWithoutFeedback: Pressable,
  };
});
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Icon/KirokuIcons', () => ({__esModule: true}));
jest.mock('@components/ScrollView', () => {
  const {ScrollView} = jest.requireActual<{
    ScrollView: React.ComponentType;
  }>('react-native');
  return {__esModule: true, default: ScrollView};
});
jest.mock('@components/Button', () => {
  const {Pressable, Text} = jest.requireActual<{
    Pressable: React.ComponentType<Record<string, unknown>>;
    Text: React.ComponentType<{children: React.ReactNode}>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      testID,
    }: {
      text: string;
      onPress: () => void;
      testID: string;
    }) => (
      <Pressable accessibilityRole="button" onPress={onPress} testID={testID}>
        <Text>{text}</Text>
      </Pressable>
    ),
  };
});
jest.mock('@libs/DayBoundaryPreview', () => {
  const actual = jest.requireActual<typeof DayBoundaryPreviewLib>(
    '@libs/DayBoundaryPreview',
  );
  return {
    ...actual,
    getMovedSessions: jest.fn(actual.getMovedSessions),
  };
});
jest.mock('@userActions/Preferences', () => ({
  updatePreferences: jest.fn(() => Promise.resolve()),
}));

const {default: createStyles} = jest.requireActual<{
  default: (theme: ThemeColors) => ThemeStyles;
}>('@styles/index');
const {default: theme} = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
);

const POPUP = 'day-boundary-intro';
const CONFIRM = 'day-boundary-intro-confirm';
const CLOSE = 'day-boundary-intro-close';
const VALUE = 'day-boundary-picker-value';
const LESS = 'day-boundary-picker-less';
const MORE = 'day-boundary-picker-more';
const EFFECT = 'day-boundary-effect';
const LEFT = 'day-boundary-tile-left';
const RIGHT = 'day-boundary-tile-right';
const {OPEN_DELAY, REST_AFTER_CLOSE} = CONST.DAY_BOUNDARY_INTRO;

const PREFERENCES: Preferences = {
  first_day_of_week: 'Monday',
  units_to_colors: {yellow: 5, orange: 10},
  drinks_to_units: {
    small_beer: 0.5,
    beer: 1,
    cocktail: 1.5,
    other: 1,
    strong_shot: 1,
    weak_shot: 0.5,
    wine: 1,
  },
  feed_intro_seen_at: 1000,
};

const session = (
  start: number,
  end: number,
  beers: number,
): DrinkingSession => ({
  start_time: start,
  end_time: end,
  timezone: 'Etc/UTC',
  type: CONST.SESSION.TYPES.LIVE,
  drinks: {[start]: {beer: beers}},
});

const SESSIONS = {
  evening: session(
    Date.UTC(2026, 11, 11, 20, 30),
    Date.UTC(2026, 11, 11, 23, 40),
    5,
  ),
  night: session(
    Date.UTC(2026, 11, 12, 1, 30),
    Date.UTC(2026, 11, 12, 2, 35),
    2,
  ),
};

type Props = React.ComponentProps<typeof DayBoundaryIntro>;

const PROPS: Props = {
  userID: 'me',
  preferences: PREFERENCES,
  sessions: SESSIONS,
  isHomeFocused: true,
  isHomeReady: true,
  isSessionOngoing: false,
  isFeedIntroDue: false,
};

const realSetTimeout = setTimeout;

/** Let Onyx tell the component, on the real clock while the other one stands. */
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

const update = jest.mocked(PreferencesActions.updatePreferences);
const isOpen = () => screen.queryByTestId(CONFIRM) !== null;
const hidden = (testID: string) =>
  screen.getByTestId(testID, {includeHiddenElements: true});
const press = async (testID: string) => {
  fireEvent.press(screen.getByTestId(testID));
  await settle();
};

/** What this device remembers about closing it. */
let closed: DayBoundaryIntroClosed | undefined;

async function mount(change: Partial<Props> = {}) {
  // eslint-disable-next-line react/jsx-props-no-spreading
  const view = render(<DayBoundaryIntro {...PROPS} {...change} />);
  await settle();
  return {
    change: async (next: Partial<Props>) => {
      // eslint-disable-next-line react/jsx-props-no-spreading
      view.rerender(<DayBoundaryIntro {...PROPS} {...next} />);
      await settle();
    },
    unmount: () => view.unmount(),
  };
}

async function open(change: Partial<Props> = {}) {
  const view = await mount(change);
  await wait(OPEN_DELAY);
  expect(isOpen()).toBe(true);
  return view;
}

beforeAll(() => {
  Onyx.init({keys: ONYXKEYS});
  // eslint-disable-next-line rulesdir/no-onyx-connect, rulesdir/prefer-onyx-connect-in-libs -- test-only read of the final Onyx state
  Onyx.connect({
    key: ONYXKEYS.DAY_BOUNDARY_INTRO_CLOSED,
    callback: value => {
      closed = value ?? undefined;
    },
  });
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockStyles.current = createStyles(theme);
  mockIsEnabled = true;
  mockIsReducedMotion = false;
  await Onyx.clear();
  await Onyx.multiSet({
    [ONYXKEYS.IS_LOADING_APP]: false,
    [ONYXKEYS.USER_DATA_HYDRATED]: true,
    [ONYXKEYS.SESSIONS_LOADED_FROM]: {me: 0},
  });
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('coming up', () => {
  it('waits a second on Home', async () => {
    await mount();
    await wait(OPEN_DELAY - 1);
    expect(isOpen()).toBe(false);
    await wait(1);
    expect(isOpen()).toBe(true);
  });

  it('stays away with the flag off', async () => {
    mockIsEnabled = false;
    await mount();
    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);
  });

  it('waits for the account', async () => {
    Onyx.multiSet({
      [ONYXKEYS.IS_LOADING_APP]: true,
      [ONYXKEYS.USER_DATA_HYDRATED]: false,
    });
    await settle();
    await mount();
    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);

    // A cancelled app open ends the loading without an answer.
    Onyx.set(ONYXKEYS.IS_LOADING_APP, false);
    await settle();
    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);

    Onyx.set(ONYXKEYS.USER_DATA_HYDRATED, true);
    await settle();
    await wait(OPEN_DELAY);
    expect(isOpen()).toBe(true);
  });

  it('starts the wait again after the start menu', async () => {
    await mount();
    await wait(OPEN_DELAY - 100);
    Onyx.merge(ONYXKEYS.MODAL, {isVisible: true});
    await settle();
    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);

    Onyx.merge(ONYXKEYS.MODAL, {isVisible: false});
    await settle();
    await wait(OPEN_DELAY - 1);
    expect(isOpen()).toBe(false);
    await wait(1);
    expect(isOpen()).toBe(true);
  });

  it('starts the wait again after a photo was up full screen', async () => {
    await mount();
    await wait(OPEN_DELAY - 100);
    let close = () => {};
    act(() => {
      close = markSessionPhotoViewerOpen();
    });
    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);

    act(() => close());
    await wait(OPEN_DELAY - 1);
    expect(isOpen()).toBe(false);
    await wait(1);
    expect(isOpen()).toBe(true);
  });

  it('stays away when a session starts during the wait', async () => {
    const {change} = await mount();
    await wait(OPEN_DELAY - 100);
    await change({isSessionOngoing: true});
    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);
  });
});

describe('the choice', () => {
  it('starts on the proposed hour and stores it once', async () => {
    const {change} = await open();
    expect(screen.getByTestId(VALUE)).toHaveTextContent('06:00');
    expect(screen.getByTestId(CONFIRM)).toHaveTextContent(
      'Start my day at 06:00',
    );

    await press(CONFIRM);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toEqual({day_start_hour: 6});
    expect(isOpen()).toBe(false);

    await change({preferences: {...PREFERENCES, day_start_hour: 6}});
    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);
    expect(closed).toBeUndefined();
  });

  it('stores midnight like any other hour', async () => {
    await open();
    for (let i = 0; i < 6; i++) {
      // eslint-disable-next-line no-await-in-loop -- one press after another
      await press(LESS);
    }
    expect(screen.getByTestId(VALUE)).toHaveTextContent('00:00');
    expect(screen.getByTestId(CONFIRM)).toHaveTextContent('Keep midnight');
    expect(screen.getByTestId(EFFECT)).toHaveTextContent(
      'Nothing changes. A new day keeps starting at midnight.',
    );

    // There's nothing before it.
    await press(LESS);
    expect(screen.getByTestId(VALUE)).toHaveTextContent('00:00');

    await press(CONFIRM);
    expect(update.mock.calls.map(([patch]) => patch)).toEqual([
      {day_start_hour: 0},
    ]);
  });

  it('ends at noon', async () => {
    await open();
    for (let i = 0; i < 7; i++) {
      // eslint-disable-next-line no-await-in-loop -- one press after another
      await press(MORE);
    }
    expect(screen.getByTestId(VALUE)).toHaveTextContent('12:00');
  });

  it('is not asked for again when the server refuses it', async () => {
    const {change} = await open();
    await press(CONFIRM);
    await change({preferences: {...PREFERENCES, day_start_hour: 6}});
    await change({preferences: PREFERENCES});
    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);
  });

  it('is not needed any more when it comes from another device', async () => {
    const {change} = await open();
    await change({preferences: {...PREFERENCES, day_start_hour: 4}});
    expect(isOpen()).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(closed).toBeUndefined();
  });
});

describe('closing it', () => {
  it.each([
    ['the cross', () => fireEvent.press(screen.getByTestId(CLOSE))],
    [
      'Android’s back or Escape',
      () => fireEvent(screen.getByTestId(POPUP), 'requestClose'),
    ],
  ])('with %s only remembers when, on this device', async (_, close) => {
    const {unmount} = await open();
    const before = Date.now();
    close();
    await settle();

    expect(isOpen()).toBe(false);
    expect(update).not.toHaveBeenCalled();
    expect(closed?.count).toBe(1);
    expect(closed?.at).toBeGreaterThanOrEqual(before);

    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);

    // The next launch is too early as well.
    unmount();
    await mount();
    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);
  });

  it('counts the times', async () => {
    Onyx.set(ONYXKEYS.DAY_BOUNDARY_INTRO_CLOSED, {
      at: Date.now() - REST_AFTER_CLOSE - OPEN_DELAY,
      count: 1,
    });
    await settle();
    await open();
    await press(CLOSE);
    expect(closed?.count).toBe(2);
  });

  it.each<[string, Partial<Props>]>([
    ['a session starts', {isSessionOngoing: true}],
    ['another screen comes over Home', {isHomeFocused: false}],
  ])('happens by itself when %s, and is not remembered', async (_, next) => {
    const {change} = await open();
    await change(next);
    expect(isOpen()).toBe(false);
    expect(closed).toBeUndefined();

    // Once in a launch is enough.
    await change({});
    await wait(10 * OPEN_DELAY);
    expect(isOpen()).toBe(false);
  });
});

describe('what it shows', () => {
  it('says what the hour does to the user’s sessions', async () => {
    await open();
    expect(screen.getByTestId(EFFECT)).toHaveTextContent(
      '1 of your sessions moves to the day before. Latest: Saturday 12 December, 01:30.',
    );
  });

  it('goes over the whole history once, and not on every step', async () => {
    await open();
    await wait(1000);
    const countWholeHistory = () =>
      jest
        .mocked(getMovedSessions)
        .mock.calls.filter(([sessions]) => sessions === SESSIONS).length;
    const before = countWholeHistory();
    expect(before).toBeGreaterThan(0);

    await press(MORE);
    await press(MORE);
    await press(LESS);
    expect(screen.getByTestId(VALUE)).toHaveTextContent('07:00');
    expect(countWholeHistory()).toBe(before);
  });

  it('gives no number until the whole history is there', async () => {
    Onyx.set(ONYXKEYS.SESSIONS_LOADED_FROM, {me: 1000});
    await settle();
    await open();
    expect(screen.getByTestId(EFFECT)).toHaveTextContent(
      'Sessions that started between 00:00 and 06:00 move to the day before.',
    );
  });

  it('opens on midnight and moves the line to the proposed hour', async () => {
    await open();
    expect(hidden(LEFT)).toHaveTextContent('115');
    expect(hidden(RIGHT)).toHaveTextContent('122');
    await wait(500);
    expect(hidden(LEFT)).toHaveTextContent('117');
    expect(hidden(RIGHT)).toHaveTextContent('12');
  });

  it('opens on the proposed hour with reduced motion', async () => {
    mockIsReducedMotion = true;
    await open();
    expect(hidden(LEFT)).toHaveTextContent('117');
    expect(hidden(RIGHT)).toHaveTextContent('12');
  });

  it('shows the sample night without dates', async () => {
    await open({sessions: {evening: SESSIONS.evening}});
    await wait(500);
    expect(hidden(LEFT)).toHaveTextContent('7');
    expect(hidden(RIGHT)).toHaveTextContent('');
    expect(screen.getByTestId(EFFECT)).toHaveTextContent(
      'None of your sessions change day.',
    );
  });

  it('keeps the picture away from screen readers', async () => {
    await open();
    expect(screen.queryByTestId('day-boundary-preview')).toBeNull();
    expect(hidden('day-boundary-preview')).toBeTruthy();
  });

  it('gives the picture the height that is left, and drops it first', async () => {
    await open();
    const layout = (testID: string, height: number) =>
      fireEvent(screen.getByTestId(testID), 'layout', {
        nativeEvent: {layout: {width: 375, height}},
      });
    const picture = () =>
      screen.queryByTestId('day-boundary-preview', {
        includeHiddenElements: true,
      });

    layout('day-boundary-intro-over-footer', 600);
    layout('day-boundary-intro-body', 350);
    expect(picture()).toHaveStyle({height: 250});

    layout('day-boundary-intro-over-footer', 900);
    expect(picture()).toHaveStyle({height: 320});

    layout('day-boundary-intro-over-footer', 549);
    expect(picture()).toBeNull();
    expect(screen.getByTestId(CLOSE)).toBeTruthy();
    expect(screen.getByTestId(CONFIRM)).toBeTruthy();
  });
});
