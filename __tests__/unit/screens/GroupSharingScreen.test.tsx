/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * "What you share" in a group (docs/group-statistics.md, 6.2): which choices
 * there are and for whom, which one is marked, and that a tap is all it takes.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps} from 'react';
import type {GroupState} from '@hooks/useGroup';
import Navigation from '@libs/Navigation/Navigation';
import GroupSharingScreen from '@screens/Groups/GroupSharingScreen';
import {setGroupCompare} from '@userActions/Group';
import ROUTES from '@src/ROUTES';
import type {Group} from '@src/types/onyx';
import {buildGroup, GROUP_ID, ME} from '../../utils/groupFixtures';
import {buildGroupState} from '../../utils/groupScreenMocks';
import type {GroupScreenMocks as Mocks} from '../../utils/groupScreenMocks';

let mockIsEnabled = true;
let mockIsHidden = false;
let mockState: GroupState;

function mockPart(name: keyof Mocks) {
  return jest.requireActual<Mocks>('../../utils/groupScreenMocks')[name];
}
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useNavigation: () => ({isFocused: () => true}),
}));
jest.mock('@components/Button', () => mockPart('button'));
jest.mock('@components/HeaderWithBackButton', () => mockPart('header'));
jest.mock('@components/Icon', () => mockPart('nothing'));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable', () => mockPart('pressable'));
jest.mock('@components/ProfileImage', () => mockPart('nothing'));
jest.mock('@components/ScreenWrapper', () => mockPart('frame'));
jest.mock('@components/ScrollView', () => mockPart('frame'));
jest.mock('@components/SelectCircle', () => mockPart('nothing'));
jest.mock('@components/Skeleton', () => mockPart('nothing'));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockPart('notFound'));
jest.mock('@hooks/useLocalize', () => mockPart('localize'));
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
jest.mock('@hooks/useCurrentUserDataVisibility', () => ({
  __esModule: true,
  default: () => (mockIsHidden ? {hide_from_all: true} : undefined),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@userActions/Group', () => ({
  __esModule: true,
  setGroupCompare: jest.fn(),
  getGroupErrorKind: (error: {kind: string}) => error.kind,
}));

const mockedCompare = jest.mocked(setGroupCompare);

const PROPS = {
  route: {key: 'k', name: 'n', params: {groupID: GROUP_ID}},
  navigation: {},
} as unknown as ComponentProps<typeof GroupSharingScreen>;
const element = () => (
  <GroupSharingScreen route={PROPS.route} navigation={PROPS.navigation} />
);

const EVERYTHING = {shares_month: true, shares_statistics: 'amounts'} as const;
const ONLY_DAYS = {shares_month: true, shares_statistics: 'days'} as const;
const ONLY_MONTH = {shares_month: true};

function openWith(
  shares: Partial<Group> = {},
  overrides: Partial<GroupState> = {},
) {
  mockState = buildGroupState(buildGroup(shares), ME, overrides);
  return render(element());
}
const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
const choices = () =>
  screen
    .getAllByRole('radio')
    .map(row => String(row.props.testID).replace('group-sharing-', ''));
const picked = () =>
  screen
    .getAllByRole('radio', {checked: true})
    .map(row => String(row.props.testID).replace('group-sharing-', ''));

beforeEach(() => {
  jest.clearAllMocks();
  mockIsEnabled = true;
  mockIsHidden = false;
  mockedCompare.mockReset();
  mockedCompare.mockResolvedValue(undefined);
});

it('is not there with the flag off', () => {
  mockIsEnabled = false;
  openWith();
  expect(screen.getByTestId('not-found')).toBeTruthy();
});

it('says who sees it, and that it goes both ways', () => {
  openWith();
  expect(screen.getByTestId('header-title')).toHaveTextContent(
    'What you share',
  );
  expect(screen.getByTestId('header-subtitle')).toHaveTextContent('Pivaři');
  expect(screen.getByText(/you see the same of them/)).toBeTruthy();
});

it.each([
  ['amounts', EVERYTHING],
  ['days', ONLY_DAYS],
  ['nothing', {}],
] satisfies Array<[string, Partial<Group>]>)(
  'has three choices, with %s marked for whoever is there',
  (choice, shares) => {
    openWith(shares);
    expect(choices()).toEqual(['amounts', 'days', 'nothing']);
    expect(picked()).toEqual([choice]);
  },
);

it('has the month as a fourth one, only until it is left', async () => {
  const {rerender} = openWith(ONLY_MONTH);
  expect(choices()).toEqual(['amounts', 'days', 'nothing', 'month']);
  expect(picked()).toEqual(['month']);
  await press('group-sharing-month');
  expect(mockedCompare).not.toHaveBeenCalled();

  await press('group-sharing-days');
  mockState = buildGroupState(buildGroup(ONLY_DAYS), ME);
  rerender(element());
  expect(choices()).toEqual(['amounts', 'days', 'nothing']);
});

it.each([
  ['amounts', {}, 'amounts'],
  ['days', EVERYTHING, 'days'],
  ['nothing', EVERYTHING, false],
] satisfies Array<[string, Partial<Group>, string | boolean]>)(
  'changes to %s at one tap',
  async (choice, shares, sent) => {
    openWith(shares);
    await press(`group-sharing-${choice}`);
    expect(mockedCompare.mock.calls).toEqual([[GROUP_ID, sent]]);
  },
);

it('sends nothing for the one in force', async () => {
  openWith(ONLY_DAYS);
  await press('group-sharing-days');
  expect(mockedCompare).not.toHaveBeenCalled();
});

it('marks the new one at once, and takes no other until it has arrived', async () => {
  let answer = () => {};
  mockedCompare.mockReturnValue(
    new Promise(resolve => {
      answer = resolve;
    }),
  );
  openWith(EVERYTHING);
  await press('group-sharing-nothing');
  expect(picked()).toEqual(['nothing']);
  await press('group-sharing-days');
  expect(mockedCompare).toHaveBeenCalledTimes(1);
  await act(async () => answer());
});

it('goes back to the one in force when that failed, and says so', async () => {
  mockedCompare.mockRejectedValueOnce({kind: 'unknown'});
  openWith(EVERYTHING);
  await press('group-sharing-nothing');
  expect(picked()).toEqual(['amounts']);
  expect(screen.getByTestId('group-sharing-error')).toHaveTextContent(
    "Couldn't change what you share. Try again.",
  );
  await press('group-sharing-nothing');
  expect(screen.queryByTestId('group-sharing-error')).toBeNull();
});

it('changes nothing without a connection', async () => {
  openWith(EVERYTHING, {isOffline: true});
  await press('group-sharing-nothing');
  expect(mockedCompare).not.toHaveBeenCalled();
});

it('has only Nothing for somebody who hides from everybody, and says why', async () => {
  mockIsHidden = true;
  openWith(EVERYTHING);
  ['group-sharing-days', 'group-sharing-amounts'].forEach(choice => {
    expect(screen.getByTestId(choice)).toBeDisabled();
    // To be seen as well.
    expect(screen.getByTestId(choice)).toHaveStyle({opacity: 0.5});
  });
  expect(screen.getByTestId('group-sharing-nothing')).not.toHaveStyle({
    opacity: 0.5,
  });
  await press('group-month-open-privacy');
  expect(Navigation.navigate).toHaveBeenCalledWith(ROUTES.SETTINGS_PRIVACY);
  await press('group-sharing-nothing');
  expect(mockedCompare).toHaveBeenCalledWith(GROUP_ID, false);
});
