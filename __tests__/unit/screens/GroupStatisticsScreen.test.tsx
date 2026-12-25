/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape, and the histories are keyed by their days */

/**
 * The screen that compares a group's statistics (docs/group-statistics.md, 4):
 * what's on it for one, two and more people, that it never ranks them, what it
 * says while there are no figures, and what happens to somebody's figures once
 * they're gone. The figures here are worked out by hand from the days below.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps} from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, TextStyle} from 'react-native';
import type {GroupState} from '@hooks/useGroup';
import type {GroupStatisticsState} from '@hooks/useGroupStatistics';
import type {StatisticsRange} from '@libs/GroupStatistics';
import Navigation from '@libs/Navigation/Navigation';
import {toDayKey, toDayNumber} from '@libs/Statistics/ledger';
import type {DayNumber} from '@libs/Statistics/ledger';
import GroupStatisticsScreen from '@screens/Groups/GroupStatisticsScreen';
import {foldGroupMonthOffer, setGroupCompare} from '@userActions/Group';
import ROUTES from '@src/ROUTES';
import type {
  Group,
  GroupStatistics,
  GroupStatisticsPerson,
  GroupStatisticsView,
} from '@src/types/onyx';
import {
  ADAM,
  buildGroup,
  GROUP_ID,
  KUBA,
  ME,
  TERKA,
} from '../../utils/groupFixtures';
import {buildGroupState} from '../../utils/groupScreenMocks';
import type {GroupScreenMocks as Mocks} from '../../utils/groupScreenMocks';
import {
  buildGroupStatistics,
  drinker,
  UNITS,
} from '../../utils/groupStatisticsFixtures';

let mockIsEnabled = true;
let mockIsHidden = false;
/** Friends the user hides from, and only from them */
let mockHiddenFrom: Record<string, true> | undefined;
/** Runs each time somebody's photo is drawn, and so each time their row is. */
const mockDrawPhoto = jest.fn();
/** Whether the user is still on the screen, or has gone on to another one. */
let mockIsInFront = true;
let mockFriends: Record<string, true> = {};
let mockState: GroupState;
let mockStatistics: Partial<GroupStatisticsState> = {};
let mockView: GroupStatisticsView | undefined;
let mockIsViewLoaded = true;
const mockListeners = new Set<() => void>();
/** The days the screen asked for last */
let mockRange: StatisticsRange | undefined;

function mockPart(name: keyof Mocks) {
  return jest.requireActual<Mocks>('../../utils/groupScreenMocks')[name];
}
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useNavigation: () => ({isFocused: () => mockIsInFront}),
}));
jest.mock('@components/Button', () => mockPart('button'));
jest.mock('@components/HeaderWithBackButton', () => mockPart('header'));
jest.mock('@components/Icon', () => mockPart('nothing'));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable', () => mockPart('pressable'));
jest.mock('@components/ProfileImage', () => ({
  __esModule: true,
  default: () => {
    mockDrawPhoto();
    return null;
  },
}));
jest.mock('@components/ScreenWrapper', () => mockPart('frame'));
jest.mock('@components/ScrollView', () => mockPart('frame'));
/** On the web each of them is an image with this name. */
jest.mock('@components/Skeleton', () => {
  const {View} =
    jest.requireActual<Record<'View', React.ElementType>>('react-native');
  return {
    __esModule: true,
    default: () => <View accessible role="img" aria-label="Loading..." />,
  };
});
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockPart('notFound'));
jest.mock('@hooks/useLocalize', () => mockPart('localize'));
jest.mock('@components/PeriodHeader', () => {
  const {Pressable} =
    jest.requireActual<Record<'Pressable', React.ElementType>>('react-native');
  return {
    PeriodNavButton: ({
      direction,
      disabled,
      onPress,
    }: {
      direction: string;
      disabled: boolean;
      onPress: () => void;
    }) => (
      <Pressable
        accessibilityRole="button"
        testID={`go-${direction}`}
        disabled={disabled}
        onPress={onPress}
      />
    ),
  };
});
/** The sheet without its modal: there while it's open. */
jest.mock('@screens/Statistics/period/sheets/StatisticsSheet', () => {
  const {Pressable, Text, View} =
    jest.requireActual<
      Record<'Pressable' | 'Text' | 'View', React.ElementType>
    >('react-native');
  return {
    __esModule: true,
    default: ({
      isVisible,
      title,
      subtitle,
      onClose,
      children,
      testID,
    }: {
      isVisible: boolean;
      title: string;
      subtitle?: string;
      onClose: () => void;
      children: React.ReactNode;
      testID: string;
    }) =>
      isVisible ? (
        <View testID={testID}>
          <Text testID="sheet-title">{title}</Text>
          <Text testID="sheet-subtitle">{subtitle}</Text>
          <Pressable
            accessibilityRole="button"
            testID="sheet-close"
            onPress={onClose}
          />
          {children}
        </View>
      ) : null,
  };
});
jest.mock('@hooks/useStyledSafeAreaInsets', () => ({
  __esModule: true,
  default: () => ({paddingBottom: 0}),
}));
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 320, windowHeight: 640}),
}));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => true,
}));
jest.mock('@hooks/useGroupStatisticsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@hooks/useGroup', () => ({
  __esModule: true,
  default: () => mockState,
}));
jest.mock('@hooks/useStoredGroup', () => ({
  __esModule: true,
  default: () => ({group: mockState.group, listItem: mockState.listItem}),
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({friends: mockFriends}),
}));
jest.mock('@hooks/useCurrentUserDataVisibility', () => ({
  __esModule: true,
  default: () => ({hide_from_all: mockIsHidden, hidden_from: mockHiddenFrom}),
}));
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => ({first_day_of_week: 'Monday', drinks_to_units: UNITS}),
}));
jest.mock('@hooks/useGroupStatistics', () => ({
  __esModule: true,
  default: (
    _groupID: string,
    getRange: (today: DayNumber) => StatisticsRange,
  ) => {
    mockRange = getRange(Number(mockStatistics.today));
    return mockStatistics;
  },
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
/** Only what's remembered of the last visit comes from here. */
jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  const {useSyncExternalStore} = jest.requireActual<typeof React>('react');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => {
      const view = useSyncExternalStore(
        listener => {
          mockListeners.add(listener);
          return () => mockListeners.delete(listener);
        },
        () => mockView,
      );
      return [
        key === 'groupStatisticsView' ? view : undefined,
        {status: mockIsViewLoaded ? 'loaded' : 'loading'},
      ];
    },
  };
});
jest.mock('@userActions/GroupStatistics', () => ({
  __esModule: true,
  setGroupStatisticsView: (view: GroupStatisticsView) => {
    mockView = {...mockView, ...view};
    mockListeners.forEach(listener => listener());
  },
}));
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  setGroupCompare: jest.fn(),
  foldGroupMonthOffer: jest.fn(),
  getGroupErrorKind: (error: {kind: string}) => error.kind,
}));

const mockedCompare = jest.mocked(setGroupCompare);
const mockedNavigate = jest.mocked(Navigation.navigate);
const mockedGoBack = jest.mocked(Navigation.goBack);
const refresh = jest.fn(() => Promise.resolve());
const refreshGroup = jest.fn(() => Promise.resolve());

/** December so far is 24 days, next to the first 24 of November. */
const MY_DAYS = drinker({
  '2026-10-05': 1,
  '2026-11-07': 4,
  '2026-11-10': 2,
  '2026-12-05': 2,
});
const KUBA_DAYS = drinker({
  '2026-10-03': 1,
  '2026-11-20': 4,
  '2026-12-01': 5,
  '2026-12-02': 3,
});
/** Shows only the days */
const TERKA_DAYS: GroupStatisticsPerson = {
  shares: 'days',
  days: {'2026-10-10': true, '2026-11-03': true, '2026-12-08': true},
};

function compared(overrides: Partial<Group> = {}): Group {
  return buildGroup({
    shares_month: true,
    shares_statistics: 'amounts',
    ...overrides,
  });
}

function hold(
  people: GroupStatistics['people'] | null = {
    [TERKA]: TERKA_DAYS,
    [KUBA]: KUBA_DAYS,
    [ME]: MY_DAYS,
  },
  rest: Partial<GroupStatisticsState> = {},
): void {
  mockStatistics = {
    // From long before the days above, so that no period here lacks any.
    statistics: people
      ? buildGroupStatistics({people, since: '2025-01-01'})
      : undefined,
    today: toDayNumber('2026-12-24'),
    isSharing: true,
    isCovered: !!people,
    isLoading: false,
    errorKind: undefined,
    refresh,
    ...rest,
  };
}

const PROPS = {
  route: {key: 'k', name: 'n', params: {groupID: GROUP_ID}},
  navigation: {},
} as unknown as ComponentProps<typeof GroupStatisticsScreen>;
const element = () => (
  <GroupStatisticsScreen route={PROPS.route} navigation={PROPS.navigation} />
);
const open = () => render(element());

const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
const pressTab = (name: string) =>
  act(async () => {
    fireEvent.press(screen.getByRole('tab', {name}));
  });
const rowIDs = () =>
  screen
    .queryAllByTestId(/^group-statistics-row-/)
    .map(row => String(row.props.testID).replace('group-statistics-row-', ''));
const labelOf = (testID: string) =>
  screen.getByTestId(testID).props.accessibilityLabel as string;
const spokenOf = (userID: string) => labelOf(`group-statistics-row-${userID}`);
/** A part of a row or the legend, which a screen reader never gets to. */
const HIDDEN = {includeHiddenElements: true};
const textOf = (part: string, userID: string) =>
  screen.getByTestId(`group-statistics-${part}-${userID}`, HIDDEN);

beforeEach(() => {
  jest.clearAllMocks();
  mockIsEnabled = true;
  mockIsHidden = false;
  mockHiddenFrom = undefined;
  mockIsInFront = true;
  mockIsViewLoaded = true;
  mockView = undefined;
  mockFriends = {[KUBA]: true, [TERKA]: true};
  mockState = buildGroupState(compared(), ME, {refresh: refreshGroup});
  mockedCompare.mockReset();
  mockedCompare.mockResolvedValue(undefined);
  hold();
});

describe('the screen', () => {
  it('is not there with the flag off', () => {
    mockIsEnabled = false;
    open();
    expect(screen.getByTestId('not-found')).toBeTruthy();
    expect(screen.queryByTestId('group-statistics-scroll')).toBeNull();
  });

  it("says what it is, with the group's name under it", () => {
    open();
    expect(screen.getByTestId('header-title')).toHaveTextContent('Statistics');
    expect(screen.getByTestId('header-subtitle')).toHaveTextContent('Pivaři');
  });

  it('opens on a month of alcohol-free days, next to the month before', () => {
    open();
    expect(screen.getByRole('tab', {name: 'Month'})).toBeSelected();
    expect(screen.getByRole('tab', {name: 'Alcohol-free'})).toBeSelected();
    expect(screen.getByText('December 2026')).toBeTruthy();
    expect(screen.getByText('vs November')).toBeTruthy();
    expect(
      screen.getByRole('heading', {name: 'Alcohol-free days'}),
    ).toBeTruthy();
    expect(screen.getByTestId('group-statistics-change')).toHaveTextContent(
      '1 more than at this point in November.',
    );
    expect(
      screen.getByTestId('group-statistics-legend', HIDDEN),
    ).toHaveTextContent('by 24 Decemberby 24 November');
  });

  it('opens on what was looked at last, and remembers what is picked', async () => {
    mockView = {kind: 'week', figure: 'units'};
    open();
    expect(screen.getByRole('tab', {name: 'Week'})).toBeSelected();
    expect(screen.getByRole('tab', {name: 'Units'})).toBeSelected();
    await pressTab('Year');
    await pressTab('Sessions');
    expect(mockView).toEqual({kind: 'year', figure: 'sessions'});
    expect(screen.getByRole('tab', {name: 'Year'})).toBeSelected();
    expect(screen.getByRole('heading', {name: 'Sessions'})).toBeTruthy();
  });

  it('has no period of everything there is', () => {
    open();
    expect(screen.queryByRole('tab', {name: 'All'})).toBeNull();
    expect(screen.getAllByRole('tab')).toHaveLength(8);
  });

  it('waits for what was looked at last before it shows a period', () => {
    mockIsViewLoaded = false;
    open();
    expect(screen.getByTestId('group-statistics-loading')).toBeTruthy();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });

  it('goes back in time, asks for those days, and goes no further than now', async () => {
    open();
    expect(screen.getByTestId('go-right')).toBeDisabled();
    const before = Number(mockRange?.needed);
    await press('go-left');
    expect(screen.getByText('November 2026')).toBeTruthy();
    expect(Number(mockRange?.needed)).toBeLessThan(before);
    // It's over, so it goes by its name.
    expect(
      screen.getByTestId('group-statistics-legend', HIDDEN),
    ).toHaveTextContent('NovemberOctober');
    expect(spokenOf(KUBA)).toBe(
      'Kuba: 29 of 30 alcohol-free days in November. In October it was 30.',
    );
    await press('go-right');
    expect(screen.getByText('December 2026')).toBeTruthy();
  });

  it('switches the comparison to a year earlier', async () => {
    open();
    await press('statistics-switch-comparison');
    expect(screen.getByText('vs December 2025')).toBeTruthy();
    expect(toDayKey(Number(mockRange?.needed))).toBe('2025-12-01');
  });
});

describe('the rows', () => {
  it('start with the user and go by name, whatever the figures are', async () => {
    open();
    expect(rowIDs()).toEqual([ME, KUBA, TERKA]);
    await pressTab('Units');
    expect(rowIDs()).toEqual([ME, KUBA, TERKA]);
    hold({[ME]: KUBA_DAYS, [KUBA]: MY_DAYS, [TERKA]: TERKA_DAYS});
    screen.rerender(element());
    expect(rowIDs()).toEqual([ME, KUBA, TERKA]);
  });

  it('have the figure, the one before and what is read out', () => {
    open();
    expect(textOf('now', ME)).toHaveTextContent('23 of 24');
    expect(textOf('before', ME)).toHaveTextContent('was 22');
    expect(textOf('now', KUBA)).toHaveTextContent('22 of 24');
    expect(textOf('before', KUBA)).toHaveTextContent('was 23');
    expect(spokenOf(KUBA)).toBe(
      'Kuba: 22 of 24 alcohol-free days by 24 December. By 24 November it was 23.',
    );
  });

  it("put nobody's change in words but the user's own", async () => {
    open();
    await pressTab('Units');
    expect(screen.getAllByText(/ (more|fewer) than /)).toHaveLength(1);
    expect(screen.getByTestId('group-statistics-change')).toHaveTextContent(
      '4 fewer than at this point in November.',
    );
    expect(textOf('now', KUBA)).toHaveTextContent('8');
    expect(spokenOf(KUBA)).toBe(
      'Kuba: 8 units by 24 December. By 24 November it was 4.',
    );
  });

  it('say that somebody shows only days, in place of a figure', async () => {
    open();
    expect(textOf('now', TERKA)).toHaveTextContent('23 of 24');
    await pressTab('Sessions');
    expect(textOf('text', TERKA)).toHaveTextContent('Compares days only');
    expect(
      screen.queryByTestId(`group-statistics-now-${TERKA}`, HIDDEN),
    ).toBeNull();
    expect(spokenOf(TERKA)).toBe('Terka: Compares days only.');
  });

  it('say what everyone drinks, without a sentence, bars or units', async () => {
    open();
    await pressTab('Drinks');
    expect(textOf('text', KUBA)).toHaveTextContent('100% beer');
    expect(screen.queryByTestId('group-statistics-change')).toBeNull();
    expect(screen.queryByTestId('group-statistics-legend', HIDDEN)).toBeNull();
    expect(screen.getByTestId('group-statistics-note')).toHaveTextContent(
      "Private sessions aren't counted.",
    );
  });

  it('say whose units they are only where there are units', async () => {
    open();
    expect(screen.getByTestId('group-statistics-note')).toHaveTextContent(
      "Private sessions aren't counted.",
    );
    await pressTab('Units');
    expect(screen.getByTestId('group-statistics-note')).toHaveTextContent(
      "Private sessions aren't counted. Everyone's drinks are counted in your units.",
    );
  });

  it('have the user in bold and as large as everybody else', () => {
    open();
    const styleOf = (part: string, userID: string) =>
      StyleSheet.flatten(
        textOf(part, userID).props.style as StyleProp<TextStyle>,
      );
    expect(styleOf('now', ME)).toEqual(styleOf('now', KUBA));
    expect(styleOf('before', ME)).toEqual(styleOf('before', KUBA));
  });

  it('leave out whoever is no longer a friend, left, or never was one', () => {
    hold({
      [ME]: MY_DAYS,
      [KUBA]: KUBA_DAYS,
      [TERKA]: TERKA_DAYS,
      [ADAM]: KUBA_DAYS,
    });
    open();
    expect(rowIDs()).toEqual([ME, KUBA, TERKA]);
    const group = compared();
    delete group.members[TERKA];
    mockState = buildGroupState(group, ME);
    screen.rerender(element());
    expect(rowIDs()).toEqual([]);
    // Two are left, so it's the two of them now.
    expect(screen.getByTestId('group-statistics-pair')).toBeTruthy();
    expect(screen.queryByText('Terka', HIDDEN)).toBeNull();
  });

  it('leave out a friend the user has just hidden from', () => {
    open();
    expect(rowIDs()).toEqual([ME, KUBA, TERKA]);
    mockFriends = {...mockFriends, [ADAM]: true};
    mockHiddenFrom = {[TERKA]: true};
    hold({
      [ME]: MY_DAYS,
      [KUBA]: KUBA_DAYS,
      [TERKA]: TERKA_DAYS,
      [ADAM]: KUBA_DAYS,
    });
    screen.rerender(element());
    expect(rowIDs()).toEqual([ME, ADAM, KUBA]);
    expect(screen.queryByText('Terka', HIDDEN)).toBeNull();
  });

  it('say so when nobody else compares', () => {
    hold({[ME]: MY_DAYS});
    open();
    expect(rowIDs()).toEqual([ME]);
    expect(screen.getByTestId('group-statistics-only-you')).toHaveTextContent(
      'None of your friends here compare yet.',
    );
  });

  it('lead to the month for somebody who compares only that', async () => {
    hold({[ME]: MY_DAYS, [KUBA]: {shares: 'month'}, [TERKA]: TERKA_DAYS});
    open();
    expect(textOf('text', KUBA)).toHaveTextContent(
      'Compares only this month and last',
    );
    await press(`group-statistics-row-${KUBA}`);
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.GROUP_MONTH.getRoute(GROUP_ID),
    );
    expect(screen.queryByTestId('group-statistics-sheet')).toBeNull();
  });
});

describe('the sheet with the two of you', () => {
  const openKuba = async () => {
    open();
    await press(`group-statistics-row-${KUBA}`);
  };

  it('has every figure of the two for the same period', async () => {
    await openKuba();
    expect(screen.getByTestId('sheet-title')).toHaveTextContent(
      'December 2026',
    );
    expect(screen.getByTestId('sheet-subtitle')).toHaveTextContent(
      'vs November',
    );
    expect(screen.getByRole('heading', {name: 'You and Kuba'})).toBeTruthy();
    expect(
      screen
        .getAllByTestId(
          /^group-statistics-pair-(freeDays|units|sessions|drinks)/,
        )
        .map(card => String(card.props.testID)),
    ).toEqual([
      'group-statistics-pair-freeDays',
      'group-statistics-pair-units',
      'group-statistics-pair-unitsPerDay',
      'group-statistics-pair-sessions',
      'group-statistics-pair-drinks',
    ]);
    expect(
      screen
        .getAllByTestId(`group-statistics-pair-row-${KUBA}`)
        .map(row => row.props.accessibilityLabel as string),
    ).toEqual([
      'Kuba: 22 of 24 alcohol-free days by 24 December. By 24 November it was 23.',
      'Kuba: 8 units by 24 December. By 24 November it was 4.',
      'Kuba: 4 units on a day with drinks by 24 December. By 24 November it was 4.',
      'Kuba: 2 sessions by 24 December. By 24 November it was 1.',
      'Kuba: 100% beer by 24 December.',
    ]);
  });

  it("is not there for the user's own row", async () => {
    open();
    await press(`group-statistics-row-${ME}`);
    expect(screen.queryByTestId('group-statistics-sheet')).toBeNull();
  });

  it('says why there is only one card for somebody who shows only days', async () => {
    open();
    await press(`group-statistics-row-${TERKA}`);
    expect(screen.getByTestId('group-statistics-pair-freeDays')).toBeTruthy();
    expect(screen.queryByTestId('group-statistics-pair-units')).toBeNull();
    expect(
      screen.getByTestId('group-statistics-pair-days-only'),
    ).toHaveTextContent('Terka compares days only.');
  });

  it('opens and closes without drawing the list under it again', async () => {
    open();
    mockDrawPhoto.mockClear();
    await press(`group-statistics-row-${KUBA}`);
    expect(screen.getByTestId('group-statistics-sheet')).toBeTruthy();
    // The two in the sheet, and none of the three in the list.
    expect(mockDrawPhoto).toHaveBeenCalledTimes(2);
    mockDrawPhoto.mockClear();
    await press('sheet-close');
    expect(screen.queryByTestId('group-statistics-sheet')).toBeNull();
    expect(mockDrawPhoto.mock.calls.length).toBeLessThanOrEqual(2);
    expect(rowIDs()).toEqual([ME, KUBA, TERKA]);
  });

  it("opens the person's profile", async () => {
    await openKuba();
    await press('group-statistics-open-profile');
    expect(mockedNavigate).toHaveBeenCalledWith(ROUTES.PROFILE.getRoute(KUBA));
  });

  it('closes, and can be opened for somebody else', async () => {
    await openKuba();
    await press('sheet-close');
    expect(screen.queryByTestId('group-statistics-sheet')).toBeNull();
    await press(`group-statistics-row-${TERKA}`);
    expect(screen.getByRole('heading', {name: 'You and Terka'})).toBeTruthy();
  });

  it.each([
    [
      'stops comparing',
      () => hold({[ME]: MY_DAYS, [TERKA]: TERKA_DAYS, [ADAM]: KUBA_DAYS}),
    ],
    ['is no friend any more', () => (mockFriends = {[TERKA]: true})],
    ['is hidden from', () => (mockHiddenFrom = {[KUBA]: true})],
    [
      'leaves the group',
      () => {
        const group = compared();
        delete group.members[KUBA];
        mockState = buildGroupState(group, ME);
      },
    ],
  ])(
    'goes away with the figures when that person %s, and stays closed',
    async (_what, change) => {
      await openKuba();
      const before = {friends: mockFriends, state: mockState};
      change();
      screen.rerender(element());
      expect(screen.queryByTestId('group-statistics-sheet')).toBeNull();
      expect(screen.queryByText(/Kuba/, HIDDEN)).toBeNull();

      mockFriends = before.friends;
      mockHiddenFrom = undefined;
      mockState = before.state;
      hold();
      screen.rerender(element());
      expect(rowIDs()).toEqual([ME, KUBA, TERKA]);
      expect(screen.queryByTestId('group-statistics-sheet')).toBeNull();
    },
  );

  it('gives way to the screen when only the two are left', async () => {
    await openKuba();
    hold({[ME]: MY_DAYS, [KUBA]: KUBA_DAYS});
    screen.rerender(element());
    expect(screen.queryByTestId('group-statistics-sheet')).toBeNull();
    // Once, and not in the sheet and under it.
    expect(screen.getAllByTestId('group-statistics-pair')).toHaveLength(1);
  });

  it('goes away when the user stops comparing on another device', async () => {
    await openKuba();
    mockState = buildGroupState(buildGroup(), ME);
    hold(null, {isSharing: false});
    screen.rerender(element());
    expect(screen.queryByTestId('group-statistics-sheet')).toBeNull();
    expect(screen.queryByText(/22 of 24/, HIDDEN)).toBeNull();
    expect(screen.getByTestId('group-statistics-offer')).toBeTruthy();
  });

  it('goes away when the user is taken out of the group', async () => {
    await openKuba();
    mockState = buildGroupState(undefined, ME, {status: 'gone'});
    hold(null, {isSharing: false});
    screen.rerender(element());
    expect(screen.queryByTestId('group-statistics-sheet')).toBeNull();
    expect(screen.getByTestId('group-gone')).toBeTruthy();
  });
});

describe('two people', () => {
  beforeEach(() => hold({[ME]: MY_DAYS, [KUBA]: KUBA_DAYS}));

  it('are side by side on the screen itself, with nothing to choose', () => {
    open();
    expect(screen.getByTestId('group-statistics-pair')).toBeTruthy();
    expect(screen.queryByTestId('group-statistics-figures')).toBeNull();
    expect(rowIDs()).toEqual([]);
    expect(screen.getByTestId('group-statistics-pair-units')).toBeTruthy();
    expect(screen.getByTestId('group-statistics-open-profile')).toBeTruthy();
    expect(screen.getByTestId('group-statistics-note')).toHaveTextContent(
      /counted in your units\.$/,
    );
    expect(screen.getByTestId('group-month-stop')).toBeTruthy();
  });

  it('have half of the line each for a name, and all of it read out', () => {
    const long = 'Nejneobhospodařovávatelnějšímu_z_moravy_88';
    const group = compared();
    mockState = buildGroupState(
      {
        ...group,
        member_profiles: {
          ...group.member_profiles,
          [KUBA]: {display_name: long},
        },
      },
      ME,
    );
    open();
    expect(screen.getByRole('heading', {name: `You and ${long}`})).toBeTruthy();
    const [name] = screen.getAllByText(long, HIDDEN);
    expect(name.props.numberOfLines).toBe(2);
    // On the web a word is never narrower than it is without the second one.
    expect(name).toHaveStyle({flexShrink: 1, minWidth: 0});
  });

  it('keep the period on top', async () => {
    open();
    await press('go-left');
    expect(screen.getByText('November 2026')).toBeTruthy();
    expect(screen.getByTestId('group-statistics-pair')).toBeTruthy();
  });

  it('lead to the month when the other one compares only that', async () => {
    hold({[ME]: MY_DAYS, [KUBA]: {shares: 'month'}});
    open();
    const [row] = screen.getAllByTestId(`group-statistics-pair-row-${KUBA}`);
    await act(async () => {
      fireEvent.press(row);
    });
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.GROUP_MONTH.getRoute(GROUP_ID),
    );
  });
});

describe('somebody who shows only days', () => {
  beforeEach(() => {
    mockState = buildGroupState(compared({shares_statistics: 'days'}), ME);
    mockView = {figure: 'units'};
  });

  it('has nothing to choose, and the way to the rest', async () => {
    open();
    expect(screen.queryByTestId('group-statistics-figures')).toBeNull();
    expect(
      screen.getByRole('heading', {name: 'Alcohol-free days'}),
    ).toBeTruthy();
    expect(rowIDs()).toEqual([ME, KUBA, TERKA]);
    await press('group-statistics-compare-more');
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.GROUP_SHARING.getRoute(GROUP_ID),
    );
  });

  it('is not told that the other one shows only days', async () => {
    open();
    await press(`group-statistics-row-${KUBA}`);
    expect(screen.getByTestId('group-statistics-pair-freeDays')).toBeTruthy();
    expect(screen.queryByTestId('group-statistics-pair-units')).toBeNull();
    expect(screen.queryByTestId('group-statistics-pair-days-only')).toBeNull();
  });
});

describe('without figures', () => {
  it('holds the places of as many as can come, under a period that works', async () => {
    hold(null, {isLoading: true});
    open();
    expect(screen.getByTestId('group-statistics-loading')).toBeTruthy();
    expect(screen.getByRole('progressbar')).toBeTruthy();
    await press('go-left');
    expect(screen.getByText('November 2026')).toBeTruthy();
    await pressTab('Units');
    expect(screen.getByRole('heading', {name: 'Units'})).toBeTruthy();
  });

  it.each<[string, () => void]>([
    ['the list', () => {}],
    ['the two', () => (mockFriends = {[KUBA]: true})],
    ['the whole screen', () => (mockIsViewLoaded = false)],
  ])('is one progress bar and not many pictures for %s', (_what, set) => {
    set();
    hold(null, {isLoading: true});
    open();
    expect(screen.getAllByRole('progressbar')).toHaveLength(1);
    expect(
      screen.getAllByLabelText('Loading...', HIDDEN).length,
    ).toBeGreaterThan(5);
    expect(screen.queryAllByLabelText('Loading...')).toEqual([]);
  });

  it('says to connect without a connection, with nothing to press', () => {
    mockState = buildGroupState(compared(), ME, {isOffline: true});
    hold(null, {errorKind: 'offline'});
    open();
    expect(screen.getByTestId('group-statistics-offline')).toHaveTextContent(
      /Connect to see this period\./,
    );
    expect(screen.queryByTestId('group-statistics-retry')).toBeNull();
  });

  it.each([
    ['for no known reason', 'unknown'],
    // What a request that didn't get through says, with a connection too.
    ['as the request got nowhere', 'offline'],
    ['as the server knows of no sharing', 'not_sharing'],
  ] as const)(
    'says that it did not come %s, and reads the group again as well',
    async (_why, errorKind) => {
      hold(null, {errorKind});
      open();
      expect(screen.getByTestId('group-statistics-failed')).toHaveTextContent(
        /Couldn't load this period\./,
      );
      expect(screen.queryByTestId('group-statistics-offline')).toBeNull();
      await press('group-statistics-retry');
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(refreshGroup).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps what is here when a later read fails, and says so', async () => {
    hold(undefined, {errorKind: 'unknown'});
    open();
    expect(rowIDs()).toHaveLength(3);
    expect(
      screen.getByTestId('group-statistics-failed-to-refresh'),
    ).toHaveTextContent(/Couldn't load the latest figures\./);
    await press('group-statistics-retry');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('shows what was loaded last without a connection', () => {
    mockState = buildGroupState(compared(), ME, {isOffline: true});
    hold();
    open();
    expect(rowIDs()).toHaveLength(3);
    expect(
      screen.queryByTestId('group-statistics-failed-to-refresh'),
    ).toBeNull();
  });

  it('waits for the group before it says anything', () => {
    mockState = buildGroupState(undefined, ME);
    hold(null, {isSharing: false});
    open();
    expect(screen.getByTestId('group-statistics-loading')).toBeTruthy();
    expect(screen.queryByTestId('group-statistics-offer')).toBeNull();
  });
});

describe('somebody who does not compare', () => {
  beforeEach(() => {
    mockState = buildGroupState(buildGroup(), ME);
    hold(null, {isSharing: false});
  });

  it('is asked first, and told what the others will see', async () => {
    open();
    expect(screen.getByTestId('group-statistics-offer')).toBeTruthy();
    expect(screen.getByText(/see the same of you/)).toBeTruthy();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(screen.queryByTestId('group-month-stop')).toBeNull();
    expect(mockedCompare).not.toHaveBeenCalled();
    await press('group-statistics-accept');
    expect(mockedCompare).toHaveBeenCalledWith(GROUP_ID, 'amounts');
  });

  it('agrees to nothing with the line about only days', async () => {
    open();
    await press('group-statistics-only-free-days');
    expect(mockedCompare).not.toHaveBeenCalled();
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.GROUP_SHARING.getRoute(GROUP_ID),
    );
  });

  it('puts it away and goes back', async () => {
    open();
    await press('group-statistics-not-now');
    expect(jest.mocked(foldGroupMonthOffer)).toHaveBeenCalledWith(GROUP_ID);
    expect(mockedGoBack).toHaveBeenCalledWith(ROUTES.GROUP.getRoute(GROUP_ID));
  });

  it('is told when it did not work', async () => {
    mockedCompare.mockRejectedValueOnce({kind: 'unknown'});
    open();
    await press('group-statistics-accept');
    expect(
      screen.getByTestId('group-statistics-offer-error'),
    ).toHaveTextContent("Couldn't start comparing. Try again.");
  });

  it('cannot say yes without a connection', async () => {
    mockState = buildGroupState(buildGroup(), ME, {isOffline: true});
    open();
    await press('group-statistics-accept');
    expect(mockedCompare).not.toHaveBeenCalled();
  });

  it('has the offer with the month alone too', () => {
    mockState = buildGroupState(buildGroup({shares_month: true}), ME);
    open();
    expect(screen.getByTestId('group-statistics-offer')).toBeTruthy();
  });

  it('is told why, and not asked, while they hide from everybody', () => {
    mockIsHidden = true;
    open();
    expect(screen.queryByTestId('group-statistics-offer')).toBeNull();
    expect(screen.getByTestId('group-month-open-privacy')).toBeTruthy();
    expect(screen.queryByTestId('group-month-stop')).toBeNull();
  });
});

describe('the end of the screen', () => {
  it.each([
    ['', () => {}],
    [
      ', also while the rows are on their way',
      () => hold(null, {isLoading: true}),
    ],
  ])('leads to what is shared%s', async (_when, set) => {
    set();
    open();
    await press('group-statistics-change-sharing');
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.GROUP_SHARING.getRoute(GROUP_ID),
    );
  });

  it('stops at one tap and goes back, without offering it again', async () => {
    mockedCompare.mockImplementation(() => {
      mockState = buildGroupState(buildGroup(), ME);
      hold(null, {isSharing: false});
      return Promise.resolve();
    });
    open();
    await press('group-month-stop');
    expect(mockedCompare).toHaveBeenCalledWith(GROUP_ID, false);
    expect(mockedGoBack).toHaveBeenCalledWith(ROUTES.GROUP.getRoute(GROUP_ID));
    screen.rerender(element());
    expect(screen.queryByTestId('group-statistics-offer')).toBeNull();
    expect(rowIDs()).toEqual([]);
  });

  it('stops, and goes nowhere, when the user has left meanwhile', async () => {
    let answer = () => {};
    mockedCompare.mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    open();
    await press('group-month-stop');
    mockIsInFront = false;
    mockState = buildGroupState(buildGroup(), ME);
    hold(null, {isSharing: false});
    await act(async () => answer());
    expect(mockedGoBack).not.toHaveBeenCalled();
    // What's true now is there when they come back.
    screen.rerender(element());
    expect(screen.getByTestId('group-statistics-offer')).toBeTruthy();
  });

  it('stays, and says so, when stopping did not work', async () => {
    mockedCompare.mockRejectedValueOnce({kind: 'unknown'});
    open();
    await press('group-month-stop');
    expect(screen.getByTestId('group-month-stop-error')).toHaveTextContent(
      "Couldn't stop comparing. Try again.",
    );
    expect(mockedGoBack).not.toHaveBeenCalled();
    expect(rowIDs()).toHaveLength(3);
    // And can be asked again.
    await press('group-month-stop');
    expect(mockedCompare).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('group-month-stop-error')).toBeNull();
  });

  it.each([
    ['for somebody who hides from everybody', () => (mockIsHidden = true)],
    ['when the figures did not come', () => hold(null, {errorKind: 'unknown'})],
    ['while they are on their way', () => hold(null, {isLoading: true})],
    ['before a period is known', () => (mockIsViewLoaded = false)],
  ])('can stop %s', async (_when, set) => {
    set();
    open();
    expect(rowIDs()).toEqual([]);
    await press('group-month-stop');
    expect(mockedCompare).toHaveBeenCalledWith(GROUP_ID, false);
  });
});
