/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A group's settings, handing it over and reporting it (docs/groups.md, 4.7 and
 * 5.2): what each role finds there, what's asked first, and what each choice
 * does.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps} from 'react';
import type {GroupState} from '@hooks/useGroup';
import Navigation from '@libs/Navigation/Navigation';
import GroupHandOverScreen from '@screens/Groups/GroupHandOverScreen';
import GroupSettingsScreen from '@screens/Groups/GroupSettingsScreen';
import ReportGroupScreen from '@screens/Groups/ReportGroupScreen';
import {
  deleteGroup,
  reportGroup,
  resetGroupCode,
  setGroupCompare,
  updateGroup,
} from '@userActions/Group';
import {handOverGroup, leaveGroup} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DataVisibility, Group} from '@src/types/onyx';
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

const {OWNER, ADMIN, MEMBER} = CONST.GROUP.ROLE;

let mockAreGroupsEnabled = true;
let mockIsStatisticsEnabled = false;
/** Whether the user is still on the screen, or has gone on to another one. */
let mockIsInFront = true;
let mockState: GroupState;
let mockInvites: Array<{groupID: string}> = [];
let mockVisibility: Partial<DataVisibility> | undefined;

function mockPart(name: keyof Mocks) {
  return jest.requireActual<Mocks>('../../utils/groupScreenMocks')[name];
}
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useNavigation: () => ({isFocused: () => mockIsInFront}),
  useIsFocused: () => mockIsInFront,
}));
jest.mock('@components/Button', () => mockPart('button'));
jest.mock('@components/ConfirmModal', () => mockPart('confirmModal'));
jest.mock('@components/FixedFooter', () => mockPart('frame'));
jest.mock('@components/FlexibleLoadingIndicator', () => mockPart('nothing'));
jest.mock('@components/HeaderWithBackButton', () => mockPart('header'));
jest.mock('@components/Icon', () => mockPart('nothing'));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable', () => mockPart('pressable'));
jest.mock('@components/ProfileImage', () => mockPart('nothing'));
jest.mock('@components/ScreenWrapper', () => mockPart('frame'));
jest.mock('@components/SelectCircle', () => mockPart('nothing'));
jest.mock('@components/Switch', () => mockPart('switchModule'));
jest.mock('@components/TextInput', () => mockPart('textInput'));
jest.mock('@hooks/useLocalize', () => mockPart('localize'));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockPart('notFound'));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockAreGroupsEnabled,
}));
jest.mock('@hooks/useGroupStatisticsEnabled', () => ({
  __esModule: true,
  default: () => mockIsStatisticsEnabled,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockState.isOffline}),
}));
jest.mock('@hooks/useGroup', () => ({
  __esModule: true,
  default: () => mockState,
}));
jest.mock('@hooks/useGroupList', () => ({
  __esModule: true,
  default: () => ({groups: [], invites: mockInvites, isLoaded: true}),
}));
jest.mock('@hooks/useCurrentUserDataVisibility', () => ({
  __esModule: true,
  default: () => mockVisibility,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn(), dismissModal: jest.fn()},
}));
jest.mock('@userActions/Group', () => ({
  getGroupErrorKind: (error: {kind: string}) => error.kind,
  deleteGroup: jest.fn(),
  reportGroup: jest.fn(),
  resetGroupCode: jest.fn(),
  setGroupCompare: jest.fn(),
  updateGroup: jest.fn(),
}));
jest.mock('@userActions/GroupMembership', () => ({
  handOverGroup: jest.fn(),
  leaveGroup: jest.fn(),
}));

const mocked = {
  deleteGroup: jest.mocked(deleteGroup),
  handOver: jest.mocked(handOverGroup),
  leave: jest.mocked(leaveGroup),
  report: jest.mocked(reportGroup),
  reset: jest.mocked(resetGroupCode),
  compare: jest.mocked(setGroupCompare),
  update: jest.mocked(updateGroup),
};

const buildProps = (params: Record<string, string> = {}) =>
  ({
    route: {key: 'k', name: 'n', params: {groupID: GROUP_ID, ...params}},
    navigation: {},
  }) as unknown as ComponentProps<typeof GroupSettingsScreen> &
    ComponentProps<typeof GroupHandOverScreen> &
    ComponentProps<typeof ReportGroupScreen>;

const settings = () => {
  const {route, navigation} = buildProps();
  return <GroupSettingsScreen route={route} navigation={navigation} />;
};
const handOver = (params?: Record<string, string>) => {
  const {route, navigation} = buildProps(params);
  return <GroupHandOverScreen route={route} navigation={navigation} />;
};
const report = () => {
  const {route, navigation} = buildProps();
  return <ReportGroupScreen route={route} navigation={navigation} />;
};
/** The settings as `userID` sees them. */
function openSettingsAs(
  userID: string,
  group: Group = buildGroup(),
  overrides: Partial<GroupState> = {},
) {
  mockState = buildGroupState(group, userID, overrides);
  return render(settings());
}
const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
const flip = (name: string) =>
  act(async () => {
    fireEvent.press(screen.getByRole('switch', {name}));
  });
const getRows = () =>
  screen
    .getAllByTestId(
      /^group-settings-(edit|members-can-invite|reset-link|compare|sharing|report|hand-over|leave|delete)$/,
    )
    .map(row => String(row.props.testID).replace('group-settings-', ''));

beforeEach(() => {
  jest.clearAllMocks();
  mockAreGroupsEnabled = true;
  mockIsStatisticsEnabled = false;
  mockIsInFront = true;
  mockVisibility = undefined;
  mockInvites = [];
  mockState = buildGroupState(buildGroup(), ME);
  mocked.deleteGroup.mockResolvedValue(undefined);
  mocked.handOver.mockResolvedValue(undefined);
  mocked.leave.mockResolvedValue(undefined);
  mocked.report.mockResolvedValue(undefined);
  mocked.reset.mockResolvedValue('newcode234');
  mocked.compare.mockResolvedValue(undefined);
  mocked.update.mockResolvedValue(undefined);
});

describe('what each role finds', () => {
  it('is their own part for a member, the group too for an admin, all for the owner', () => {
    openSettingsAs(ME);
    expect(getRows()).toEqual(['compare', 'report', 'leave']);
    screen.unmount();

    openSettingsAs(
      ME,
      buildGroup({
        members: {
          [KUBA]: {role: OWNER, joined_at: 1},
          [ME]: {role: ADMIN, joined_at: 2},
        },
      }),
    );
    expect(getRows()).toEqual([
      'edit',
      'members-can-invite',
      'reset-link',
      'compare',
      'report',
      'leave',
    ]);
    screen.unmount();

    openSettingsAs(KUBA);
    expect(getRows()).toEqual([
      'edit',
      'members-can-invite',
      'reset-link',
      'compare',
      'report',
      'hand-over',
      'leave',
      'delete',
    ]);
  });

  it('leads to the other screens', async () => {
    openSettingsAs(KUBA);
    await press('group-settings-edit');
    await press('group-settings-report');
    await press('group-settings-hand-over');
    expect(
      jest.mocked(Navigation.navigate).mock.calls.map(([to]) => to),
    ).toEqual([
      ROUTES.GROUP_EDIT.getRoute(GROUP_ID),
      ROUTES.GROUP_REPORT.getRoute(GROUP_ID),
      ROUTES.GROUP_HAND_OVER.getRoute(GROUP_ID),
    ]);
  });
});

describe('who can invite', () => {
  const NAME = 'Everyone can invite';

  it('shows where it is going until the server answers', async () => {
    let answer = () => {};
    mocked.update.mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    openSettingsAs(KUBA);
    expect(screen.getByRole('switch', {name: NAME})).toBeChecked();
    await flip(NAME);
    expect(mocked.update).toHaveBeenCalledWith(GROUP_ID, {
      members_can_invite: false,
    });
    expect(screen.getByRole('switch', {name: NAME})).not.toBeChecked();
    expect(screen.getByRole('switch', {name: NAME})).toBeDisabled();
    await act(async () => answer());
  });

  it('goes back and says so when that failed', async () => {
    mocked.update.mockRejectedValue({kind: 'conflict'});
    openSettingsAs(KUBA);
    await flip(NAME);
    expect(screen.getByRole('switch', {name: NAME})).toBeChecked();
    expect(
      screen.getByTestId('group-settings-members-can-invite-error'),
    ).toHaveTextContent('Something changed in the meantime. Try again.');
  });
});

describe('the link', () => {
  it('is reset after a question, and says it was', async () => {
    openSettingsAs(KUBA);
    await press('group-settings-reset-link');
    expect(screen.getByTestId('confirm-title')).toHaveTextContent(
      'Reset the link?',
    );
    expect(mocked.reset).not.toHaveBeenCalled();
    await press('confirm-yes');
    expect(mocked.reset).toHaveBeenCalledWith(GROUP_ID);
    expect(
      screen.getByTestId('group-settings-reset-link-detail'),
    ).toHaveTextContent('The old link no longer works');
  });
});

describe('comparing', () => {
  const NAME = 'Compare my month';

  it('starts and stops', async () => {
    const {rerender} = openSettingsAs(ME);
    await flip(NAME);
    expect(mocked.compare).toHaveBeenCalledWith(GROUP_ID, true);

    mockState = buildGroupState(buildGroup({shares_month: true}), ME);
    rerender(settings());
    mocked.compare.mockRejectedValue({kind: 'unknown'});
    await flip(NAME);
    expect(mocked.compare).toHaveBeenLastCalledWith(GROUP_ID, false);
    expect(screen.getByRole('switch', {name: NAME})).toBeChecked();
    expect(screen.getByTestId('group-settings-compare-error')).toBeTruthy();
  });

  it('can be stopped by somebody who hides from all friends', async () => {
    mockVisibility = {hide_from_all: true};
    openSettingsAs(ME, buildGroup({shares_month: true}));
    const control = screen.getByRole('switch', {name: NAME});
    expect(control).toBeChecked();
    expect(control).toBeEnabled();
    expect(
      screen.getByTestId('group-settings-compare-detail'),
    ).toHaveTextContent(/You hide your data from all friends/);
    await flip(NAME);
    expect(mocked.compare).toHaveBeenCalledWith(GROUP_ID, false);
  });

  it('cannot be started by them, and says why', async () => {
    mockVisibility = {hide_from_all: true};
    openSettingsAs(ME, buildGroup());
    const control = screen.getByRole('switch', {name: NAME});
    expect(control).not.toBeChecked();
    expect(control).toBeDisabled();
    expect(
      screen.getByTestId('group-settings-compare-detail'),
    ).toHaveTextContent(/You hide your data from all friends/);
    await press('group-settings-open-privacy');
    expect(Navigation.navigate).toHaveBeenCalledWith(ROUTES.SETTINGS_PRIVACY);
  });
});

describe('what is shared, with statistics on', () => {
  beforeEach(() => {
    mockIsStatisticsEnabled = true;
  });

  it('is a row with the choice in force, in place of the switch', async () => {
    openSettingsAs(ME, buildGroup());
    expect(getRows()).toEqual(['sharing', 'report', 'leave']);
    expect(screen.queryByRole('switch')).toBeNull();
    await press('group-settings-sharing');
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.GROUP_SHARING.getRoute(GROUP_ID),
    );
    expect(mocked.compare).not.toHaveBeenCalled();
  });

  it.each([
    ['Everything', {shares_month: true, shares_statistics: 'amounts'}],
    ['Only alcohol-free days', {shares_month: true, shares_statistics: 'days'}],
    ['Only this month and last', {shares_month: true}],
    ['Nothing', {shares_month: false}],
  ] satisfies Array<[string, Partial<Group>]>)(
    'says "%s", and reads it out with the name of the row',
    (choice, shares) => {
      openSettingsAs(ME, buildGroup(shares));
      expect(
        screen.getByTestId('group-settings-sharing-detail'),
      ).toHaveTextContent(choice);
      expect(
        screen.getByRole('button', {name: `What you share, ${choice}`}),
      ).toBeTruthy();
    },
  );

  it('can be opened without a connection and by somebody hidden', () => {
    mockVisibility = {hide_from_all: true};
    openSettingsAs(ME, buildGroup(), {isOffline: true});
    expect(screen.getByTestId('group-settings-sharing')).toBeEnabled();
  });
});

describe('leaving', () => {
  it('asks a member once, then closes everything of the group', async () => {
    openSettingsAs(ME);
    await press('group-settings-leave');
    expect(screen.getByTestId('confirm-title')).toHaveTextContent(
      'Leave Pivaři?',
    );
    expect(screen.getByTestId('confirm-prompt')).toHaveTextContent(
      "Nobody is told. You'll need an invite or the link to come back.",
    );
    await press('confirm-no');
    expect(mocked.leave).not.toHaveBeenCalled();

    await press('group-settings-leave');
    await press('confirm-yes');
    expect(mocked.leave).toHaveBeenCalledWith(GROUP_ID);
    expect(Navigation.dismissModal).toHaveBeenCalledTimes(1);
  });

  it('keeps the settings in sight when the group goes before the screen', async () => {
    let answer = () => {};
    mocked.leave.mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    const {rerender} = openSettingsAs(ME);
    await press('group-settings-leave');
    await press('confirm-yes');
    mockState = buildGroupState(undefined, ME, {status: 'gone'});
    rerender(settings());
    expect(screen.getByTestId('group-settings-leave')).toBeTruthy();
    expect(screen.queryByTestId('group-gone')).toBeNull();
    await act(async () => answer());
  });

  it('sends the owner to pick somebody first', async () => {
    openSettingsAs(KUBA);
    await press('group-settings-leave');
    expect(screen.queryByTestId('confirm')).toBeNull();
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.GROUP_HAND_OVER.getRoute(GROUP_ID, true),
    );
  });

  it('tells the last one that it ends the group', async () => {
    openSettingsAs(
      KUBA,
      buildGroup({members: {[KUBA]: {role: OWNER, joined_at: 1}}}),
    );
    await press('group-settings-leave');
    expect(screen.getByTestId('confirm-prompt')).toHaveTextContent(
      /^You're the last one here/,
    );
  });

  it('stays and says why when it failed', async () => {
    mocked.leave.mockRejectedValue({kind: 'unknown'});
    openSettingsAs(ME);
    await press('group-settings-leave');
    await press('confirm-yes');
    expect(Navigation.dismissModal).not.toHaveBeenCalled();
    expect(screen.getByTestId('group-settings-leave-error')).toHaveTextContent(
      "Couldn't leave the crew. Try again.",
    );
  });
});

describe('deleting', () => {
  it('asks the owner, then closes everything of the group', async () => {
    openSettingsAs(KUBA);
    await press('group-settings-delete');
    expect(screen.getByTestId('confirm-title')).toHaveTextContent(
      'Delete Pivaři?',
    );
    await press('confirm-yes');
    expect(mocked.deleteGroup).toHaveBeenCalledWith(GROUP_ID);
    expect(Navigation.dismissModal).toHaveBeenCalledTimes(1);
  });
});

describe('an answer after the user has gone on to something else', () => {
  /** A request that's answered when `answer` is called. */
  function hold(): {request: Promise<void>; answer: () => void} {
    let answer = () => {};
    const request = new Promise<void>(resolve => {
      answer = resolve;
    });
    return {request, answer: () => answer()};
  }
  const expectNothingClosed = () => {
    expect(Navigation.dismissModal).not.toHaveBeenCalled();
    expect(Navigation.goBack).not.toHaveBeenCalled();
  };

  it.each([
    ['leaving', ME, 'group-settings-leave', () => mocked.leave],
    ['deleting', KUBA, 'group-settings-delete', () => mocked.deleteGroup],
  ])(
    'to %s closes nothing, and the settings say that it is gone',
    async (_what, userID, row, getRequest) => {
      const {request, answer} = hold();
      getRequest().mockReturnValue(request);
      const {rerender} = openSettingsAs(userID);
      await press(row);
      await press('confirm-yes');

      mockIsInFront = false;
      mockState = buildGroupState(undefined, userID, {status: 'gone'});
      rerender(settings());
      await act(async () => answer());
      expectNothingClosed();
      expect(screen.getByTestId('group-gone')).toBeTruthy();
    },
  );

  it.each([
    ['handing over', undefined, () => mocked.handOver, 'group-not-allowed'],
    ['leaving with it', {leave: 'true'}, () => mocked.leave, 'group-gone'],
  ])(
    'to %s closes nothing, and the screen says how it is now',
    async (_what, params, getRequest, now) => {
      const {request, answer} = hold();
      getRequest().mockReturnValue(request);
      mockState = buildGroupState(buildGroup(), KUBA);
      const {rerender} = render(handOver(params));
      await press('group-hand-over-submit');

      mockIsInFront = false;
      mockState =
        now === 'group-gone'
          ? buildGroupState(undefined, KUBA, {status: 'gone'})
          : buildGroupState(
              buildGroup({
                members: {
                  [KUBA]: {role: ADMIN, joined_at: 1},
                  [TERKA]: {role: OWNER, joined_at: 2},
                },
              }),
              KUBA,
            );
      rerender(handOver(params));
      await act(async () => answer());
      expectNothingClosed();
      expect(screen.getByTestId(now)).toBeTruthy();
    },
  );

  it('to a report is said when they come back, not over the other screen', async () => {
    const {request, answer} = hold();
    mocked.report.mockReturnValue(request);
    const {rerender} = render(report());
    await press('group-report-harassment');
    await press('group-report-submit');

    mockIsInFront = false;
    await act(async () => answer());
    expect(screen.queryByTestId('confirm')).toBeNull();
    expectNothingClosed();

    mockIsInFront = true;
    rerender(report());
    expect(screen.getByTestId('confirm-title')).toHaveTextContent(
      'Report received',
    );
  });
});

describe('without a connection', () => {
  it('has everything that changes the group off', () => {
    openSettingsAs(KUBA, buildGroup(), {isOffline: true});
    ['reset-link', 'leave', 'delete'].forEach(row =>
      expect(screen.getByTestId(`group-settings-${row}`)).toBeDisabled(),
    );
    screen
      .getAllByRole('switch')
      .forEach(control => expect(control).toBeDisabled());
  });
});

describe('handing over', () => {
  it('offers the one who has been there longest first', async () => {
    mockState = buildGroupState(buildGroup(), KUBA);
    render(handOver());
    expect(screen.getByTestId(`group-hand-over-${TERKA}`)).toBeChecked();
    await press(`group-hand-over-${ADAM}`);
    expect(screen.getByTestId(`group-hand-over-${TERKA}`)).not.toBeChecked();
    await press('group-hand-over-submit');
    expect(mocked.handOver).toHaveBeenCalledWith(GROUP_ID, ADAM);
    expect(Navigation.goBack).toHaveBeenCalledWith(
      ROUTES.GROUP_SETTINGS.getRoute(GROUP_ID),
    );
  });

  it('leaves too when that is what it was opened for', async () => {
    mockState = buildGroupState(buildGroup(), KUBA);
    render(handOver({leave: 'true'}));
    // The new owner gets a notification, unlike anybody when a member leaves.
    expect(
      screen.getByText(
        "Only the new owner is told. You'll need an invite or the link to come back.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/Nobody is told/)).toBeNull();
    expect(screen.getByTestId('group-hand-over-submit')).toHaveTextContent(
      'Hand over and leave',
    );
    await press('group-hand-over-submit');
    expect(mocked.leave).toHaveBeenCalledWith(GROUP_ID, TERKA);
    expect(mocked.handOver).not.toHaveBeenCalled();
    expect(Navigation.dismissModal).toHaveBeenCalledTimes(1);
  });

  it('puts nobody else in the place of somebody who has left', async () => {
    mockState = buildGroupState(buildGroup(), KUBA);
    const {rerender} = render(handOver());
    await press(`group-hand-over-${ADAM}`);
    mockState = buildGroupState(
      buildGroup({
        members: {
          [KUBA]: {role: OWNER, joined_at: 1},
          [TERKA]: {role: MEMBER, joined_at: 2},
        },
      }),
      KUBA,
    );
    rerender(handOver());
    expect(screen.getByTestId(`group-hand-over-${TERKA}`)).not.toBeChecked();
    expect(screen.getByTestId('group-hand-over-submit')).toBeDisabled();
  });

  it('says what went wrong, and stays', async () => {
    mocked.handOver.mockRejectedValue({kind: 'unknown'});
    mockState = buildGroupState(buildGroup(), KUBA);
    render(handOver());
    await press('group-hand-over-submit');
    expect(screen.getByTestId('group-hand-over-error')).toHaveTextContent(
      "Couldn't hand over the crew. Try again.",
    );
    expect(Navigation.goBack).not.toHaveBeenCalled();
    expect(screen.getByTestId('group-hand-over-submit')).toBeEnabled();
  });

  it('is only for the owner, and needs somebody to hand over to', () => {
    mockState = buildGroupState(buildGroup(), ME);
    render(handOver());
    expect(screen.getByTestId('group-not-allowed')).toBeTruthy();
    screen.unmount();

    mockState = buildGroupState(
      buildGroup({members: {[KUBA]: {role: OWNER, joined_at: 1}}}),
      KUBA,
    );
    render(handOver());
    expect(screen.getByTestId('group-hand-over-nobody')).toBeTruthy();
  });
});

describe('reporting', () => {
  it('needs a reason, sends it with the words, and thanks', async () => {
    render(report());
    expect(screen.getByTestId('group-report-submit')).toBeDisabled();
    await press('group-report-harassment');
    fireEvent.changeText(
      screen.getByTestId('group-report-description'),
      'Bullying',
    );
    await press('group-report-submit');
    expect(mocked.report).toHaveBeenCalledWith(GROUP_ID, {
      reason: CONST.REPORT.REASON.HARASSMENT,
      description: 'Bullying',
    });
    expect(screen.getByTestId('confirm-title')).toHaveTextContent(
      'Report received',
    );
    await press('confirm-yes');
    expect(Navigation.goBack).toHaveBeenCalledWith(
      ROUTES.GROUP_SETTINGS.getRoute(GROUP_ID),
    );
  });

  it('is there for somebody only invited, and goes back to the invite', async () => {
    mockInvites = [{groupID: GROUP_ID}];
    // The server doesn't show the group to them.
    mockState = buildGroupState(undefined, ME, {status: 'gone'});
    render(report());
    expect(screen.queryByTestId('group-gone')).toBeNull();
    await press('group-report-inappropriate-name');
    await press('group-report-submit');
    expect(mocked.report).toHaveBeenCalledWith(GROUP_ID, {
      reason: CONST.REPORT.REASON.INAPPROPRIATE_NAME,
      description: '',
    });
    await press('confirm-yes');
    // The invite is under the modal.
    expect(Navigation.dismissModal).toHaveBeenCalledTimes(1);
    expect(Navigation.goBack).not.toHaveBeenCalled();
  });

  it('keeps what was written when it failed', async () => {
    mocked.report.mockRejectedValue({kind: 'rate_limited'});
    render(report());
    await press('group-report-inappropriate-name');
    await press('group-report-submit');
    expect(screen.getByTestId('group-report-error')).toHaveTextContent(
      'Too many tries. Wait a minute and try again.',
    );
    expect(screen.queryByTestId('confirm')).toBeNull();
    expect(screen.getByTestId('group-report-inappropriate-name')).toBeChecked();
  });
});

describe('with groups off', () => {
  it('none of these screens is there', () => {
    mockAreGroupsEnabled = false;
    [settings(), handOver(), report()].forEach(element => {
      render(element);
      expect(screen.getByTestId('not-found')).toBeTruthy();
      screen.unmount();
    });
  });
});
