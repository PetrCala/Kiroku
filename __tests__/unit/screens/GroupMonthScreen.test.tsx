/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Comparing a month in a group (docs/groups.md, 6): on the group's page and on
 * its own screen. That it never ranks, which rows have a number, what's asked
 * before anything is shared, and how to stop.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps, ComponentType, ReactNode} from 'react';
import {StyleSheet} from 'react-native';
import type {StyleProp, TextStyle} from 'react-native';
import getGroupMonthContent from '@components/Groups/getGroupMonthContent';
import GroupMonthSection from '@components/Groups/GroupMonthSection';
import type {GroupState} from '@hooks/useGroup';
import type {GroupMonthsState} from '@hooks/useGroupMonths';
import Navigation from '@libs/Navigation/Navigation';
import GroupMonthScreen from '@screens/Groups/GroupMonthScreen';
import {foldGroupMonthOffer, setGroupCompare} from '@userActions/Group';
import csCz from '@src/languages/cs_cz';
import en from '@src/languages/en';
import ROUTES from '@src/ROUTES';
import type {Group, GroupMonth, GroupMonths} from '@src/types/onyx';
import {
  ADAM,
  buildGroup,
  GROUP_ID,
  KUBA,
  ME,
  TERKA,
} from '../../utils/groupFixtures';
import type {GroupScreenMocks as Mocks} from '../../utils/groupScreenMocks';

const EVA = 'eva';
const ZOE = 'zoe';

let mockAreGroupsEnabled = true;
let mockIsStatisticsEnabled = false;
/** Whether the user is still on the screen, or has gone on to another one. */
let mockIsInFront = true;
let mockIsHidden = false;
let mockFriends: Record<string, true> = {};
let mockState: Partial<GroupState> = {};
let mockMonths: Partial<GroupMonthsState> = {};
/** The groups whose offer was put away, and whether that's been read yet. */
let mockFolded: Record<string, true> | undefined;
let mockIsStorageRead = true;

const MOCKS = '../../utils/groupScreenMocks';
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useNavigation: () => ({isFocused: () => mockIsInFront}),
}));
jest.mock('@components/Button', () => jest.requireActual<Mocks>(MOCKS).button);
jest.mock(
  '@components/Pressable',
  () => jest.requireActual<Mocks>(MOCKS).pressable,
);
jest.mock(
  '@components/HeaderWithBackButton',
  () => jest.requireActual<Mocks>(MOCKS).header,
);
jest.mock(
  '@components/ScreenWrapper',
  () => jest.requireActual<Mocks>(MOCKS).frame,
);
jest.mock(
  '@components/ScrollView',
  () => jest.requireActual<Mocks>(MOCKS).frame,
);
jest.mock('@components/Icon', () => jest.requireActual<Mocks>(MOCKS).nothing);
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock(
  '@components/ProfileImage',
  () => jest.requireActual<Mocks>(MOCKS).nothing,
);
jest.mock(
  '@components/Skeleton',
  () => jest.requireActual<Mocks>(MOCKS).nothing,
);
jest.mock('@components/TopTabBar', () => ({
  __esModule: true,
  default: () => null,
  TOP_TAB_COMMON_OPTIONS: {},
}));
type TabViewProps = {
  navigationState: {index: number; routes: Array<{key: string; title: string}>};
  onIndexChange: (index: number) => void;
  renderScene: (props: {route: {key: string; title: string}}) => ReactNode;
};
jest.mock('react-native-tab-view', () => {
  const {Pressable, View} =
    jest.requireActual<
      Record<'Pressable' | 'View', ComponentType<Record<string, unknown>>>
    >('react-native');
  return {
    TabView: ({navigationState, onIndexChange, renderScene}: TabViewProps) => (
      <View>
        {navigationState.routes.map(({key, title}, index) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityLabel={title}
            accessibilityState={{selected: index === navigationState.index}}
            onPress={() => onIndexChange(index)}
          />
        ))}
        {renderScene({route: navigationState.routes[navigationState.index]})}
      </View>
    ),
  };
});
jest.mock(
  '@screens/ErrorScreen/NotFoundScreen',
  () => jest.requireActual<Mocks>(MOCKS).notFound,
);
jest.mock(
  '@hooks/useLocalize',
  () => jest.requireActual<Mocks>(MOCKS).localize,
);
jest.mock('@hooks/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({windowWidth: 320}),
}));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockAreGroupsEnabled,
}));
jest.mock('@hooks/useGroupStatisticsEnabled', () => ({
  __esModule: true,
  default: () => mockIsStatisticsEnabled,
}));
jest.mock('@hooks/useGroup', () => ({
  __esModule: true,
  default: () => mockState,
}));
jest.mock('@hooks/useStoredGroup', () => ({
  __esModule: true,
  default: () => ({group: mockState.group, listItem: mockState.listItem}),
}));
jest.mock('@hooks/useGroupMonths', () => ({
  __esModule: true,
  default: () => mockMonths,
}));
jest.mock('@hooks/useCurrentUserData', () => ({
  __esModule: true,
  default: () => ({friends: mockFriends}),
}));
jest.mock('@hooks/useCurrentUserDataVisibility', () => ({
  __esModule: true,
  default: () => (mockIsHidden ? {hide_from_all: true} : undefined),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: () => [
      mockFolded,
      {status: mockIsStorageRead ? 'loaded' : 'loading'},
    ],
  };
});
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  setGroupCompare: jest.fn(),
  foldGroupMonthOffer: jest.fn(),
  getGroupErrorKind: (error: {kind: string}) => error.kind,
}));

const mockedCompare = jest.mocked(setGroupCompare);
const mockedFold = jest.mocked(foldGroupMonthOffer);
const mockedNavigate = jest.mocked(Navigation.navigate);
const mockedGoBack = jest.mocked(Navigation.goBack);
const refreshMonths = jest.fn(() => Promise.resolve());

const PEOPLE: Record<string, string> = {
  [ME]: 'Já',
  [KUBA]: 'Kuba',
  [TERKA]: 'Terka',
  [ADAM]: 'Adam',
  [EVA]: 'Eva',
  [ZOE]: 'Zoe',
};

/** Everybody above in one group. */
function buildBigGroup() {
  return buildGroup({
    shares_month: true,
    members: Object.fromEntries(
      Object.keys(PEOPLE).map((userID, index) => [
        userID,
        {role: 'member' as const, joined_at: index},
      ]),
    ),
    member_profiles: Object.fromEntries(
      Object.entries(PEOPLE).map(([userID, name]) => [
        userID,
        {display_name: name},
      ]),
    ),
  });
}

const CURRENT: GroupMonth = {
  month: '2026-12',
  days: 22,
  people: {
    [ZOE]: {free_days: 22},
    [TERKA]: {free_days: 0, usual: 'wine'},
    [KUBA]: {free_days: 7, usual: 'beer'},
    [EVA]: {nothing_logged: true},
    [ME]: {free_days: 19, usual: 'beer'},
  },
  own_before: {days: 22, free_days: 17},
};
const PREVIOUS: GroupMonth = {
  month: '2026-11',
  days: 30,
  people: {[ME]: {free_days: 25}, [KUBA]: {free_days: 12, usual: 'shot'}},
};

function hold(
  months: GroupMonths | null = {current: CURRENT, previous: PREVIOUS},
  rest: Partial<GroupMonthsState> = {},
): void {
  mockMonths = {
    months: months ?? undefined,
    isSharing: true,
    isLoading: false,
    errorKind: undefined,
    refresh: refreshMonths,
    ...rest,
  };
}

const PROPS = {
  route: {key: 'k', name: 'n', params: {groupID: GROUP_ID}},
  navigation: {},
} as unknown as ComponentProps<typeof GroupMonthScreen>;
const openScreen = () =>
  render(
    <GroupMonthScreen route={PROPS.route} navigation={PROPS.navigation} />,
  );
/** The month as it is on the group's page. */
const section = (group = buildBigGroup()) => (
  <GroupMonthSection
    groupID={GROUP_ID}
    group={group}
    userID={ME}
    isOffline={!!mockState.isOffline}
    monthsState={mockMonths as GroupMonthsState}
    content={getGroupMonthContent(mockMonths as GroupMonthsState, mockIsHidden)}
  />
);
const openSection = () => render(section());

const rowIDs = () =>
  screen
    .queryAllByTestId(/^group-month-row-/)
    .map(row => String(row.props.testID).replace('group-month-row-', ''));
const labelOf = (userID: string) =>
  screen.getByTestId(`group-month-row-${userID}`).props
    .accessibilityLabel as string;
const styleOf = (testID: string) =>
  StyleSheet.flatten(
    screen.getByTestId(testID).props.style as StyleProp<TextStyle>,
  );
const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockIsInFront = true;
  mockAreGroupsEnabled = true;
  mockIsStatisticsEnabled = false;
  mockFolded = undefined;
  mockIsStorageRead = true;
  mockIsHidden = false;
  mockFriends = {[KUBA]: true, [TERKA]: true, [EVA]: true, [ZOE]: true};
  mockState = {
    status: 'ready',
    group: buildBigGroup(),
    userID: ME,
    isOffline: false,
    refresh: () => Promise.resolve(),
  };
  mockedCompare.mockReset();
  mockedCompare.mockResolvedValue(undefined);
  hold();
});

describe('the rows of a month', () => {
  it('start with the user and go by name, whatever the counts are', () => {
    openScreen();
    expect(rowIDs()).toEqual([ME, EVA, KUBA, TERKA, ZOE]);
  });

  it('keep their order when the counts turn around', () => {
    hold({
      current: {
        ...CURRENT,
        people: {
          [ME]: {free_days: 0},
          [EVA]: {free_days: 1},
          [KUBA]: {free_days: 22},
          [TERKA]: {free_days: 21},
          [ZOE]: {free_days: 2},
        },
      },
      previous: PREVIOUS,
    });
    openScreen();
    expect(rowIDs()).toEqual([ME, EVA, KUBA, TERKA, ZOE]);
  });

  it('have the days under the name, as small as everything else there', () => {
    openScreen();
    const styles = [ME, KUBA, TERKA, ZOE].map(userID =>
      styleOf(`group-month-count-${userID}`),
    );
    styles.forEach(style => expect(style).toEqual(styles[0]));
    expect(styles[0]).toEqual(styleOf(`group-month-nothing-${EVA}`));
    // Never a column of numbers on the right: that would sort people.
    expect(screen.queryByText('Alcohol-free days')).toBeNull();
    expect(screen.queryByText(/^\d+ of \d+$/)).toBeNull();
  });

  it('say what the numbers are', () => {
    openScreen();
    expect(screen.getByTestId(`group-month-count-${ZOE}`)).toHaveTextContent(
      '22 of 22 alcohol-free days',
    );
    expect(screen.getByTestId(`group-month-count-${TERKA}`)).toHaveTextContent(
      '0 of 22 alcohol-free days',
    );
  });

  it.each([
    [1, 1, '1 of 1 alcohol-free day', '1 z 1 dne bez alkoholu'],
    [2, 3, '2 of 3 alcohol-free days', '2 ze 3 dnů bez alkoholu'],
    [6, 7, '6 of 7 alcohol-free days', '6 ze 7 dnů bez alkoholu'],
    [19, 22, '19 of 22 alcohol-free days', '19 z 22 dnů bez alkoholu'],
    [0, 31, '0 of 31 alcohol-free days', '0 ze 31 dnů bez alkoholu'],
  ])('put %i of %i into words', (freeDays, days, english, czech) => {
    expect(en.groups.month.count({freeDays, days})).toBe(english);
    expect(csCz.groups.month.count({freeDays, days})).toBe(czech);
  });

  it('have no number for somebody with nothing logged, and say why', () => {
    openScreen();
    expect(screen.queryByTestId(`group-month-count-${EVA}`)).toBeNull();
    expect(screen.getByTestId(`group-month-nothing-${EVA}`)).toHaveTextContent(
      'Nothing logged',
    );
    expect(screen.queryByTestId(`group-month-usual-${EVA}`)).toBeNull();
    expect(labelOf(EVA)).toBe('Eva: Nothing logged');
  });

  it('say what somebody mostly drinks, and nothing when nothing stands out', () => {
    openScreen();
    expect(screen.getByTestId(`group-month-usual-${KUBA}`)).toHaveTextContent(
      /^Beer$/,
    );
    expect(screen.queryByTestId(`group-month-usual-${ZOE}`)).toBeNull();
    expect(labelOf(KUBA)).toBe('Kuba: 7 of 22 alcohol-free days, mostly beer');
    expect(labelOf(ZOE)).toBe('Zoe: 22 of 22 alcohol-free days');
  });

  it("have last month's count under the user's own and under no other", () => {
    openScreen();
    expect(screen.getAllByTestId('group-month-own-before')).toHaveLength(1);
    expect(labelOf(ME)).toBe(
      'You: 19 of 22 alcohol-free days, mostly beer, 17 by this day last month',
    );
  });

  it("word the user's own line the same whichever way it went", () => {
    [0, 19, 22].forEach(before => {
      hold({
        current: {...CURRENT, own_before: {days: 22, free_days: before}},
        previous: PREVIOUS,
      });
      const {unmount} = openScreen();
      expect(screen.getByTestId('group-month-own-before')).toHaveTextContent(
        `By this day last month: ${before}`,
      );
      unmount();
    });
  });

  it('leave out whoever is no longer a friend or in the group', () => {
    mockFriends = {[KUBA]: true, [ZOE]: true};
    const group = buildBigGroup();
    delete group.members[ZOE];
    mockState = {...mockState, group};
    openScreen();
    expect(rowIDs()).toEqual([ME, KUBA]);
  });

  it('open the person', () => {
    openScreen();
    fireEvent.press(screen.getByTestId(`group-month-row-${KUBA}`));
    expect(mockedNavigate).toHaveBeenCalledWith(ROUTES.PROFILE.getRoute(KUBA));
  });
});

describe("the month on the group's page", () => {
  it('has the user, three more and the way to everybody', () => {
    openSection();
    expect(rowIDs()).toEqual([ME, EVA, KUBA, TERKA]);
    expect(screen.getByText('This month')).toBeTruthy();
    expect(screen.getByTestId('group-month-note')).toHaveTextContent(
      "Days with nothing logged. Private sessions aren't counted.",
    );
    fireEvent.press(screen.getByTestId('group-month-see-everyone'));
    expect(mockedNavigate).toHaveBeenCalledWith(
      ROUTES.GROUP_MONTH.getRoute(GROUP_ID),
    );
  });

  it('is the last one on the 1st', () => {
    hold({current: {...CURRENT, days: 0}, previous: PREVIOUS});
    openSection();
    expect(screen.getByText('Last month')).toBeTruthy();
    expect(screen.getByTestId(`group-month-count-${KUBA}`)).toHaveTextContent(
      '12 of 30 alcohol-free days',
    );
    expect(screen.queryByTestId('group-month-own-before')).toBeNull();
  });

  it('says so when nobody else compares', () => {
    hold({
      current: {...CURRENT, people: {[ME]: {free_days: 19}}},
      previous: PREVIOUS,
    });
    openSection();
    expect(rowIDs()).toEqual([ME]);
    expect(screen.getByTestId('group-month-only-you')).toBeTruthy();
  });

  it('holds its place while it loads', () => {
    hold(null, {isLoading: true});
    openSection();
    expect(screen.getByTestId('group-month-loading')).toBeTruthy();
    expect(screen.getByText('This month')).toBeTruthy();
  });

  it('can be read again when it did not come', async () => {
    hold(null, {errorKind: 'unknown'});
    openSection();
    expect(screen.getByTestId('group-month-failed')).toBeTruthy();
    await press('group-month-retry');
    expect(refreshMonths).toHaveBeenCalledTimes(1);
  });

  it('waits for the connection offline, with nothing to press', () => {
    hold(null, {errorKind: 'offline'});
    openSection();
    expect(screen.getByTestId('group-month-offline')).toBeTruthy();
    expect(screen.queryByTestId('group-month-retry')).toBeNull();
  });

  it('shows what was loaded last when a later read fails', () => {
    hold({current: CURRENT, previous: PREVIOUS}, {errorKind: 'unknown'});
    openSection();
    expect(rowIDs()).toHaveLength(4);
    expect(screen.queryByTestId('group-month-failed')).toBeNull();
  });

  it('tells somebody who hides from all friends why they are not in it', () => {
    mockIsHidden = true;
    openSection();
    expect(rowIDs()).toEqual([]);
    expect(screen.queryByTestId('group-month-offer')).toBeNull();
    fireEvent.press(screen.getByTestId('group-month-open-privacy'));
    expect(mockedNavigate).toHaveBeenCalledWith(ROUTES.SETTINGS_PRIVACY);
  });
});

describe('the offer to compare', () => {
  beforeEach(() => hold(null, {isSharing: false}));

  it('comes before any number and says what is shared', async () => {
    openSection();
    expect(rowIDs()).toEqual([]);
    expect(screen.getByText(/Never how much, or where/)).toBeTruthy();
    expect(mockedCompare).not.toHaveBeenCalled();
    await press('group-month-accept');
    expect(mockedCompare).toHaveBeenCalledWith(GROUP_ID, true);
  });

  it('has nothing of the statistics, which are off', () => {
    openSection();
    expect(screen.getByTestId('group-month-offer')).toBeTruthy();
    expect(screen.queryByText('Compare only alcohol-free days')).toBeNull();
    expect(screen.queryAllByTestId(/^group-statistics-/)).toEqual([]);
  });

  it('waits until there is a friend here to compare with', () => {
    mockFriends = {};
    openSection();
    expect(screen.queryByTestId('group-month-offer')).toBeNull();
  });

  it('is off without a connection', async () => {
    mockState = {...mockState, isOffline: true};
    openSection();
    await press('group-month-accept');
    expect(mockedCompare).not.toHaveBeenCalled();
  });

  it('says when it did not work, and can be tried again', async () => {
    mockedCompare.mockRejectedValueOnce({kind: 'unknown'});
    openSection();
    await press('group-month-accept');
    expect(screen.getByTestId('group-month-offer-error')).toHaveTextContent(
      "Couldn't start comparing. Try again.",
    );
    await press('group-month-accept');
    expect(screen.queryByTestId('group-month-offer-error')).toBeNull();
    expect(mockedCompare).toHaveBeenCalledTimes(2);
  });

  it('can be put away, here and on this device', async () => {
    const {rerender} = openSection();
    await press('group-month-not-now');
    expect(mockedFold).toHaveBeenCalledWith(GROUP_ID);
    expect(mockedCompare).not.toHaveBeenCalled();
    mockFolded = {[GROUP_ID]: true};
    rerender(section());
    expect(screen.queryByTestId('group-month-offer')).toBeNull();
    expect(screen.getByTestId('group-month-offer-folded')).toHaveTextContent(
      'Compare months with friends',
    );
  });

  it('is one line after that, which opens it for this visit only', async () => {
    mockFolded = {[GROUP_ID]: true};
    const {unmount} = openSection();
    expect(screen.queryByTestId('group-month-offer')).toBeNull();
    expect(screen.getByTestId('group-month-offer-folded')).toBeCollapsed();

    await press('group-month-offer-folded');
    expect(screen.getByTestId('group-month-offer')).toBeTruthy();
    expect(screen.queryByTestId('group-month-offer-folded')).toBeNull();
    await press('group-month-not-now');
    expect(screen.getByTestId('group-month-offer-folded')).toBeTruthy();

    await press('group-month-offer-folded');
    unmount();
    openSection();
    expect(screen.queryByTestId('group-month-offer')).toBeNull();
  });

  it('stays open in a group where it was not put away', () => {
    mockFolded = {'another-group': true};
    openSection();
    expect(screen.getByTestId('group-month-offer')).toBeTruthy();
  });

  it('is not shown before the device knows whether it was put away', () => {
    mockIsStorageRead = false;
    openSection();
    expect(screen.queryByTestId('group-month-offer')).toBeNull();
    expect(screen.queryByTestId('group-month-offer-folded')).toBeNull();
  });

  it("is all there is on the month's own screen too, and Not now goes back", async () => {
    openScreen();
    expect(screen.getByTestId('group-month-offer')).toBeTruthy();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    await press('group-month-not-now');
    expect(mockedFold).toHaveBeenCalledWith(GROUP_ID);
    expect(mockedGoBack).toHaveBeenCalledWith(ROUTES.GROUP.getRoute(GROUP_ID));
  });
});

describe("the way to statistics on the group's page", () => {
  const WAYS = /^(group-month-see-everyone|group-statistics-open)$/;
  const waysFor = (shares: Partial<Group>) => {
    render(section({...buildBigGroup(), ...shares}));
    return screen.queryAllByTestId(WAYS).map(line => String(line.props.testID));
  };

  it('is not there with the flag off, whatever is shared', () => {
    expect(waysFor({shares_statistics: 'amounts'})).toEqual([
      'group-month-see-everyone',
    ]);
  });

  describe('with it on', () => {
    beforeEach(() => {
      mockIsStatisticsEnabled = true;
    });

    it.each(['amounts', 'days'] as const)(
      'takes the place of "See everyone" for %s',
      async level => {
        expect(waysFor({shares_statistics: level})).toEqual([
          'group-statistics-open',
        ]);
        expect(rowIDs()).toEqual([ME, EVA, KUBA, TERKA]);
        await press('group-statistics-open');
        expect(mockedNavigate).toHaveBeenCalledWith(
          ROUTES.GROUP_STATISTICS.getRoute(GROUP_ID),
        );
      },
    );

    it.each([
      ['is on its way', () => hold(null, {isLoading: true})],
      ['did not come', () => hold(null, {errorKind: 'unknown'})],
      ['waits for a connection', () => hold(null, {errorKind: 'offline'})],
      ['is hidden with everything else', () => (mockIsHidden = true)],
    ])('is there for whoever compares when the month %s', (_what, set) => {
      set();
      expect(waysFor({shares_statistics: 'days'})).toEqual([
        'group-statistics-open',
      ]);
      screen.unmount();
      // With the month alone it leads to an offer, which can wait for the rows.
      expect(waysFor({})).toEqual([]);
    });

    it('is not under the notice for somebody who hides and compares nothing', () => {
      mockIsHidden = true;
      hold(null, {isSharing: false});
      expect(waysFor({shares_month: false})).toEqual([]);
      expect(screen.getByTestId('group-month-open-privacy')).toBeTruthy();
    });

    it('comes next to "See everyone" for the month alone', () => {
      expect(waysFor({})).toEqual([
        'group-month-see-everyone',
        'group-statistics-open',
      ]);
    });

    it('is the offer of statistics for somebody who shares nothing', async () => {
      hold(null, {isSharing: false});
      openSection();
      expect(screen.queryByTestId(WAYS)).toBeNull();
      expect(screen.queryByTestId('group-month-offer')).toBeNull();
      expect(screen.getByTestId('group-statistics-offer')).toBeTruthy();
      await press('group-statistics-accept');
      expect(mockedCompare).toHaveBeenCalledWith(GROUP_ID, 'amounts');
    });

    it('is one line once that was put away, for this visit only', async () => {
      mockFolded = {[GROUP_ID]: true};
      hold(null, {isSharing: false});
      openSection();
      const folded = screen.getByTestId('group-month-offer-folded');
      expect(folded).toHaveTextContent('Compare statistics with friends');
      await press('group-month-offer-folded');
      expect(screen.getByTestId('group-statistics-offer')).toBeTruthy();
      await press('group-statistics-not-now');
      expect(mockedFold).toHaveBeenCalledWith(GROUP_ID);
      expect(screen.getByTestId('group-month-offer-folded')).toBeTruthy();
    });

    it("is that offer on the month's own screen too", async () => {
      hold(null, {isSharing: false});
      openScreen();
      expect(screen.queryByTestId('group-month-offer')).toBeNull();
      await press('group-statistics-not-now');
      expect(mockedGoBack).toHaveBeenCalledWith(
        ROUTES.GROUP.getRoute(GROUP_ID),
      );
    });
  });
});

describe("the month's own screen", () => {
  const isOpen = (title: string) =>
    (
      screen.getByRole('tab', {name: title}).props as {
        accessibilityState: {selected: boolean};
      }
    ).accessibilityState.selected;

  it('is not there with groups off', () => {
    mockAreGroupsEnabled = false;
    openScreen();
    expect(screen.getByTestId('not-found')).toBeTruthy();
  });

  it('opens on this month and has the last one next to it', () => {
    openScreen();
    expect(screen.getByTestId('header-title')).toHaveTextContent('Pivaři');
    expect(isOpen('This month')).toBe(true);
    fireEvent.press(screen.getByRole('tab', {name: 'Last month'}));
    expect(screen.getByTestId('group-month-tab-previous')).toBeTruthy();
    expect(rowIDs()).toEqual([ME, KUBA]);
  });

  it('opens on the last month on the 1st, and says why this one is empty', () => {
    hold({current: {...CURRENT, days: 0}, previous: PREVIOUS});
    openScreen();
    expect(isOpen('Last month')).toBe(true);
    fireEvent.press(screen.getByRole('tab', {name: 'This month'}));
    expect(screen.getByTestId('group-month-no-days')).toHaveTextContent(
      'The month starts counting tomorrow.',
    );
    expect(rowIDs()).toEqual([]);
    expect(screen.getByTestId('group-month-stop')).toBeTruthy();
  });

  it('counts the people behind each drink, not the drinks', () => {
    openScreen();
    expect(screen.getByText('What the crew drinks')).toBeTruthy();
    expect(screen.getByTestId('group-drink-beer')).toHaveTextContent(
      'Beer: 2 people',
    );
    expect(screen.getByTestId('group-drink-wine')).toHaveTextContent(
      'Wine: 1 person',
    );
    expect(
      screen.getByTestId('group-drink-wine').props.accessibilityLabel,
    ).toBe('Mostly wine: 1 person');
    expect(screen.queryByTestId('group-drink-shot')).toBeNull();
  });

  it('does not sum up the drinks of somebody who is alone in it', () => {
    hold({
      current: {...CURRENT, people: {[ME]: {free_days: 1, usual: 'beer'}}},
      previous: PREVIOUS,
    });
    openScreen();
    expect(screen.queryByTestId('group-drinks')).toBeNull();
  });

  it('stops at one tap and goes back, without offering it again', async () => {
    mockedCompare.mockImplementation(() => {
      hold(null, {isSharing: false});
      return Promise.resolve();
    });
    openScreen();
    await press('group-month-stop');
    expect(mockedCompare).toHaveBeenCalledWith(GROUP_ID, false);
    expect(mockedGoBack).toHaveBeenCalledWith(ROUTES.GROUP.getRoute(GROUP_ID));
    expect(screen.queryByTestId('group-month-offer')).toBeNull();
  });

  it('stops, and goes nowhere, when the user has left meanwhile', async () => {
    let answer = () => {};
    mockedCompare.mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    openScreen();
    await press('group-month-stop');
    mockIsInFront = false;
    hold(null, {isSharing: false});
    await act(async () => answer());
    expect(mockedGoBack).not.toHaveBeenCalled();
    // What's true now is there when they come back.
    expect(screen.getByTestId('group-month-offer')).toBeTruthy();
  });

  it('stays, and says so, when stopping did not work', async () => {
    mockedCompare.mockRejectedValueOnce({kind: 'unknown'});
    openScreen();
    await press('group-month-stop');
    expect(screen.getByTestId('group-month-stop-error')).toHaveTextContent(
      "Couldn't stop comparing. Try again.",
    );
    expect(mockedGoBack).not.toHaveBeenCalled();
    expect(rowIDs()).toHaveLength(5);
    // And can be asked again.
    await press('group-month-stop');
    expect(mockedCompare).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('group-month-stop-error')).toBeNull();
  });

  it.each([
    ['for somebody who hides from all friends', () => (mockIsHidden = true)],
    ['when the month did not come', () => hold(null, {errorKind: 'unknown'})],
  ])('can stop %s', async (_when, set) => {
    set();
    openScreen();
    expect(rowIDs()).toEqual([]);
    await press('group-month-stop');
    expect(mockedCompare).toHaveBeenCalledWith(GROUP_ID, false);
    expect(mockedGoBack).toHaveBeenCalledWith(ROUTES.GROUP.getRoute(GROUP_ID));
  });

  it('has nothing to stop for somebody who does not compare', () => {
    mockIsHidden = true;
    hold(null, {isSharing: false});
    openScreen();
    expect(screen.queryByTestId('group-month-stop')).toBeNull();
  });

  it('cannot stop without a connection', async () => {
    mockState = {...mockState, isOffline: true};
    openScreen();
    await press('group-month-stop');
    expect(mockedCompare).not.toHaveBeenCalled();
  });

  it('waits for the group before it says anything', () => {
    mockState = {...mockState, status: 'loading', group: undefined};
    hold(null, {isSharing: false});
    openScreen();
    expect(screen.getByTestId('group-month-loading')).toBeTruthy();
    expect(screen.queryByTestId('group-month-offer')).toBeNull();
  });

  it('says when the group is gone', () => {
    mockState = {...mockState, status: 'gone', group: undefined};
    openScreen();
    expect(screen.getByTestId('group-gone')).toBeTruthy();
  });
});
