/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * What the screen shows while the history isn't all here (docs/statistics.md
 * §2.4): places for the cards while it's coming, and what there is, with since
 * when, once nothing more is.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import type {ReactTestInstance} from 'react-test-renderer';
import type {UseLedgerResult} from '@hooks/useStatistics/useLedger';
import * as Localize from '@libs/Localize';
import {buildLedger, toDayNumber} from '@libs/Statistics/ledger';
import type {PeriodKind} from '@libs/Statistics/ledger';
import PeriodStatistics from '@screens/Statistics/period/PeriodStatistics';
import type UnitsSection from '@screens/Statistics/period/sections/UnitsSection';
import type StatisticsSheets from '@screens/Statistics/period/sheets/StatisticsSheets';
import type {ThemeStyles} from '@styles/index';
import type {ThemeColors} from '@styles/theme/types';
import CONST from '@src/CONST';
import type {TranslationPaths} from '@src/languages/types';
import type {DrinkingSession, DrinkingSessionList} from '@src/types/onyx';
import type {DrinksToUnits} from '@src/types/onyx/Preferences';

type UnitsSectionProps = React.ComponentProps<typeof UnitsSection>;

let mockLedger: UseLedgerResult;
let mockKind: PeriodKind;

jest.mock('@hooks/useStatistics/useLedger', () => ({
  __esModule: true,
  default: () => mockLedger,
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: jest.fn()}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 393, windowHeight: 852}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => undefined,
}));
jest.mock('@screens/Statistics/period/usePeriodKind', () => ({
  __esModule: true,
  default: () => ({kind: mockKind, selectKind: jest.fn(), isLoading: false}),
}));
const mockSheets = jest.fn();
jest.mock('@screens/Statistics/period/sheets/StatisticsSheets', () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) => {
    mockSheets(props);
    return null;
  },
}));
/** Runs when the first card is on screen and the ones below aren't redrawn yet. */
let mockOnFirstCard: (props: UnitsSectionProps) => void;
jest.mock('@screens/Statistics/period/sections/UnitsSection', () => {
  const {default: ActualSection} = jest.requireActual<{
    default: typeof UnitsSection;
  }>('@screens/Statistics/period/sections/UnitsSection');
  const {useLayoutEffect} = jest.requireActual<typeof React>('react');
  function WatchedSection(props: UnitsSectionProps) {
    useLayoutEffect(() => {
      mockOnFirstCard(props);
    });
    // eslint-disable-next-line react/jsx-props-no-spreading -- the real card, watched
    return <ActualSection {...props} />;
  }
  return {__esModule: true, default: WatchedSection};
});
jest.mock('@screens/Statistics/period/NeverLogged', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: () => <View testID="statistics-never-logged" />,
  };
});
jest.mock('@components/ScrollView', () => {
  const {ScrollView} = require('react-native') as {
    ScrollView: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, default: ScrollView};
});
jest.mock('@components/Skeleton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/Icon', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/PeriodHeader', () => {
  const {Pressable} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    PeriodNavButton: ({
      direction,
      onPress,
    }: {
      direction: string;
      onPress: () => void;
    }) => (
      <Pressable
        accessibilityRole="button"
        testID={`go-${direction}`}
        onPress={onPress}
      />
    ),
  };
});
jest.mock('@components/Pressable', () => {
  const {Pressable} = require('react-native') as {
    Pressable: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, PressableWithFeedback: Pressable};
});

const theme = jest.requireActual<{default: ThemeColors}>(
  '@styles/theme/themes/light',
).default;
const createStyles = jest.requireActual<{
  default: (colors: ThemeColors) => ThemeStyles;
}>('@styles/index').default;

const DRINKS_TO_UNITS: DrinksToUnits = {
  small_beer: 0.5,
  beer: 1,
  wine: 1,
  weak_shot: 0.5,
  strong_shot: 1,
  cocktail: 1.5,
  other: 1,
};
const TODAY = toDayNumber('2026-12-23');

function getSession(day: string, beers: number): DrinkingSession {
  const start = Date.parse(`${day}T20:00:00Z`);
  return {
    type: CONST.SESSION.TYPES.EDIT,
    start_time: start,
    end_time: start,
    ongoing: false,
    timezone: 'UTC' as DrinkingSession['timezone'],
    blackout: false,
    note: '',
    drinks: {[start]: {beer: beers}},
  };
}

/** Two days in December, and a history that is known to go back to 2024. */
function show(state: Partial<UseLedgerResult>, hasSessions = true) {
  const sessions: DrinkingSessionList = hasSessions
    ? {a: getSession('2026-12-03', 2), b: getSession('2026-12-12', 3)}
    : {};
  mockLedger = {
    ledger: buildLedger(sessions, {
      personId: 'me',
      drinksToUnits: DRINKS_TO_UNITS,
      timezone: 'UTC',
      firstSessionMs: hasSessions ? Date.parse('2024-02-01T12:00Z') : undefined,
    }),
    limits: {yellow: 5, orange: 10},
    weekStart: 1,
    today: TODAY,
    status: 'ready',
    isOffline: false,
    isHistoryComplete: false,
    isHistoryStalled: false,
    loadedFromDay: toDayNumber('2026-12-10'),
    isWindowLoaded: ({start}) => start >= toDayNumber('2026-12-10'),
    ...state,
  };
  render(<PeriodStatistics />);
}

beforeEach(() => {
  mockKind = 'month';
  mockOnFirstCard = () => {};
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useTheme')
    .default.mockReturnValue(theme);
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useThemeStyles')
    .default.mockReturnValue(createStyles(theme));
  jest
    .requireMock<{default: jest.Mock}>('@hooks/useLocalize')
    .default.mockReturnValue({
      preferredLocale: CONST.LOCALES.EN,
      translate: (key: TranslationPaths, ...params: never[]) =>
        Localize.translate(CONST.LOCALES.EN, key, ...params),
    });
});

it('never shows a total that is still growing', () => {
  show({});
  expect(screen.getByTestId('statistics-held-cards')).toBeTruthy();
  expect(screen.queryByTestId('statistics-units-total')).toBeNull();
});

it('tells a screen reader what is being waited for', () => {
  const getLabel = () =>
    screen.getByTestId('statistics-held-cards').props
      .accessibilityLabel as string;
  show({});
  expect(getLabel()).toBe('Loading older sessions');
  show({status: 'loading'});
  expect(getLabel()).toBe('Loading');
});

it('says since when, and counts from there, after a failed read', () => {
  show({isHistoryStalled: true});
  expect(screen.queryByTestId('statistics-held-cards')).toBeNull();
  expect(screen.getByTestId('statistics-history-note')).toHaveTextContent(
    "Showing sessions since 10 December. Older ones couldn't be loaded. Reopen Statistics to try again.",
  );
  // Only the day that is known: the 3rd lies before it.
  expect(screen.getByTestId('statistics-units-total')).toHaveTextContent(
    '3 units',
  );
  // Nothing is compared, so nothing says that it is.
  expect(screen.queryByTestId('statistics-comparison-name')).toBeNull();
});

it('asks for a connection when that is what is missing', () => {
  show({isHistoryStalled: true, isOffline: true});
  expect(screen.getByTestId('statistics-history-note')).toHaveTextContent(
    'Showing sessions since 10 December. Connect to load older ones.',
  );
});

it('says so when the whole period is missing', () => {
  show({
    isHistoryStalled: true,
    loadedFromDay: TODAY + 1,
    isWindowLoaded: () => false,
  });
  expect(screen.getByTestId('statistics-history-note')).toHaveTextContent(
    "Couldn't load your sessions from this time. Reopen Statistics to try again.",
  );
  expect(screen.queryByTestId('statistics-units-card')).toBeNull();
});

it('is a start only for someone who has nothing older', () => {
  show({loadedFromDay: undefined}, false);
  expect(screen.queryByTestId('statistics-never-logged')).toBeNull();
  show({loadedFromDay: undefined, isHistoryComplete: true}, false);
  expect(screen.getByTestId('statistics-never-logged')).toBeTruthy();
});

it.each([
  [false, "Couldn't load your sessions. Reopen Statistics to try again."],
  [true, "Your sessions aren't on this device yet. Connect to load them."],
])('says why there is nothing at all, offline: %s', (isOffline, text) => {
  show({status: 'unavailable', isOffline}, false);
  expect(screen.getByTestId('statistics-unavailable')).toHaveTextContent(text);
});

it('begins the whole history where it is cut', () => {
  mockKind = 'all';
  show({isHistoryStalled: true});
  expect(screen.getByTestId('statistics-period-name')).toHaveTextContent(
    'Since December 2026',
  );
  expect(screen.getByTestId('statistics-history-note')).toHaveTextContent(
    "Showing sessions since 10 December. Older ones couldn't be loaded. Reopen Statistics to try again.",
  );
  expect(screen.getByTestId('statistics-units-total')).toHaveTextContent(
    '3 units',
  );
});

it('names the whole span when a cut history holds nothing', () => {
  mockKind = 'all';
  const firstDay = toDayNumber('2026-09-01');
  show({
    ledger: buildLedger(
      {},
      {
        personId: 'me',
        drinksToUnits: DRINKS_TO_UNITS,
        timezone: 'UTC',
        firstSessionMs: Date.parse('2024-02-01T12:00Z'),
      },
    ),
    isHistoryStalled: true,
    loadedFromDay: firstDay,
    isWindowLoaded: ({start}) => start >= firstDay,
  });
  expect(screen.getByTestId('statistics-period-name')).toHaveTextContent(
    'Since September 2026',
  );
  expect(screen.getByTestId('statistics-nothing-logged')).toHaveTextContent(
    'Nothing logged since September 2026.',
  );
});

it('keeps the note when the cut falls on the first day of a bar', () => {
  mockKind = 'all';
  const firstDay = toDayNumber('2026-12-01');
  show({
    isHistoryStalled: true,
    loadedFromDay: firstDay,
    isWindowLoaded: ({start}) => start >= firstDay,
  });
  expect(screen.getByTestId('statistics-period-name')).toHaveTextContent(
    'Since December 2026',
  );
  expect(screen.getByTestId('statistics-history-note')).toBeTruthy();
});

it('says what the figures under a stack are', () => {
  mockKind = 'year';
  show({isHistoryComplete: true, isWindowLoaded: () => true});
  expect(screen.getByTestId('statistics-units-split')).toHaveTextContent(
    'Units from days withup to 555 to 100over 100',
  );
});

it('splits a total into parts that add up to it', () => {
  mockKind = 'year';
  const sessions = {
    a: getSession('2026-11-03', 99.5),
    b: getSession('2026-11-05', 0.04),
    c: getSession('2026-12-03', 6.3),
    d: getSession('2026-12-12', 2.24),
  };
  show({
    ledger: buildLedger(sessions, {
      personId: 'me',
      drinksToUnits: DRINKS_TO_UNITS,
      timezone: 'UTC',
    }),
    isHistoryComplete: true,
    isWindowLoaded: () => true,
  });
  expect(screen.getByTestId('statistics-units-total')).toHaveTextContent(
    '108.1 units',
  );
  // 2.28, 6.3 and 99.5 by themselves read as 2.3, 6.3 and 99.5.
  expect(screen.getByTestId('statistics-units-split')).toHaveTextContent(
    'Units from days withup to 52.35 to 106.3over 1099.5',
  );
});

it('has a button for the comparison only where there is another one', () => {
  const ledger = buildLedger(
    {
      a: getSession('2024-12-05', 4),
      b: getSession('2026-11-03', 2),
      c: getSession('2026-12-03', 6),
    },
    {personId: 'me', drinksToUnits: DRINKS_TO_UNITS, timezone: 'UTC'},
  );
  const whole = {ledger, isHistoryComplete: true, isWindowLoaded: () => true};
  const listButton = () => screen.getByTestId('statistics-open-period-list');

  mockKind = 'month';
  show(whole);
  expect(screen.getByTestId('statistics-switch-comparison')).toBeTruthy();
  expect(listButton().props.accessibilityLabel).toBe('December 2026, show all');

  mockKind = 'year';
  show(whole);
  expect(screen.queryByTestId('statistics-switch-comparison')).toBeNull();
  // The comparison is a part of the one button then, and of what it reads as.
  expect(listButton()).toHaveTextContent('2026vs 2025');
  expect(listButton().props.accessibilityLabel).toBe('2026, vs 2025, show all');
});

describe('the cards below the first', () => {
  const MONTHS: DrinkingSessionList = {
    november: getSession('2026-11-07', 7),
    december: getSession('2026-12-12', 3),
  };
  const getBeers = () => screen.getByTestId('statistics-drink-beer');

  beforeEach(() =>
    show({
      ledger: buildLedger(MONTHS, {
        personId: 'me',
        drinksToUnits: DRINKS_TO_UNITS,
        timezone: 'UTC',
      }),
      isHistoryComplete: true,
      loadedFromDay: undefined,
      isWindowLoaded: () => true,
    }),
  );

  it('follow the period a pass after it', () => {
    const passes: unknown[] = [];
    mockOnFirstCard = ({period}) =>
      passes.push([period.offset, getBeers().props.accessibilityLabel]);
    fireEvent.press(screen.getByTestId('go-left'));

    expect(passes.at(0)).toEqual([-1, 'Beer, 3 drinks, 3 units']);
    expect(getBeers().props.accessibilityLabel).toBe('Beer, 7 drinks, 7 units');
    expect(screen.getByTestId('statistics-biggest-day')).toHaveTextContent(
      /Sat 7 Nov/,
    );
  });

  it('open a sheet about the period they still show', () => {
    let pressBeers: (() => void) | undefined;
    // What a press does while November stands over the beers of December.
    mockOnFirstCard = () => {
      let row: ReactTestInstance | null = getBeers();
      while (row && !row.props.onPress) {
        row = row.parent;
      }
      pressBeers ??= row?.props.onPress as () => void;
    };
    fireEvent.press(screen.getByTestId('go-left'));
    act(() => pressBeers?.());

    const [{period, sheet}] = mockSheets.mock.lastCall as [
      React.ComponentProps<typeof StatisticsSheets>,
    ];
    expect(period.offset).toBe(-1);
    expect(sheet).toMatchObject({
      type: 'drink',
      drinkKey: 'beer',
      source: {period: {offset: 0}},
    });
  });
});

it('leaves out what you drink when no session holds a drink', () => {
  const showDecember = (withoutDrinks: DrinkingSession) =>
    show({
      ledger: buildLedger(
        {a: withoutDrinks},
        {personId: 'me', drinksToUnits: DRINKS_TO_UNITS, timezone: 'UTC'},
      ),
      isHistoryComplete: true,
      loadedFromDay: undefined,
      isWindowLoaded: () => true,
    });
  showDecember({...getSession('2026-12-20', 0), drinks: {}});
  expect(screen.getByTestId('statistics-units-card')).toBeTruthy();
  expect(screen.getByTestId('statistics-days-card')).toBeTruthy();
  expect(screen.queryByTestId('statistics-drinks-card')).toBeNull();
  screen.unmount();

  showDecember(getSession('2026-12-20', 1));
  expect(screen.getByTestId('statistics-drinks-card')).toBeTruthy();
});

describe('what is still to come', () => {
  const weekdays =
    'Days of the week show up after two weeks with at least three days with drinks.';
  const hours = 'Time of day shows up after five live sessions.';

  /** Everything the person has, from `days` on which they drank. */
  function showHistory(days: string[], isLive: boolean) {
    const sessions = Object.fromEntries(
      days.map(day => [
        day,
        {
          ...getSession(day, 2),
          type: isLive ? CONST.SESSION.TYPES.LIVE : CONST.SESSION.TYPES.EDIT,
        },
      ]),
    );
    show({
      ledger: buildLedger(sessions, {
        personId: 'me',
        drinksToUnits: DRINKS_TO_UNITS,
        timezone: 'UTC',
      }),
      isHistoryComplete: true,
      loadedFromDay: undefined,
      isWindowLoaded: () => true,
    });
  }

  it('names what the whole history is too short for', () => {
    showHistory(['2026-12-20', '2026-12-22'], true);
    expect(screen.getByText(weekdays)).toBeTruthy();
    expect(screen.getByText(hours)).toBeTruthy();
  });

  it('says nothing about a card that only this period is too thin for', () => {
    showHistory(
      [
        '2026-11-01',
        '2026-11-06',
        '2026-11-13',
        '2026-11-20',
        '2026-11-27',
        '2026-12-22',
      ],
      true,
    );
    expect(screen.getByTestId('statistics-units-card')).toBeTruthy();
    expect(screen.queryByTestId('statistics-weekdays')).toBeNull();
    expect(screen.queryByTestId('statistics-hours')).toBeNull();
    expect(screen.queryByTestId('statistics-to-come')).toBeNull();
  });

  it('keeps to the card that is missing', () => {
    showHistory(
      ['2026-11-01', '2026-11-06', '2026-11-13', '2026-12-22'],
      false,
    );
    expect(screen.queryByText(weekdays)).toBeNull();
    expect(screen.getByText(hours)).toBeTruthy();
  });
});
