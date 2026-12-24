/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The sheet that starts a session with a group (docs/groups.md, 4.8): who's
 * ticked, what each kind of the button does, and that nothing about the group
 * keeps a session from starting.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps, ComponentType} from 'react';
import showAlert from '@components/Alert';
import type {GroupState} from '@hooks/useGroup';
import type {
  GroupSessionStart,
  GroupSessionStartResult,
} from '@hooks/useGroupSessionStart';
import Navigation from '@libs/Navigation/Navigation';
import GroupStartSessionScreen from '@screens/Groups/GroupStartSessionScreen';
import ROUTES from '@src/ROUTES';
import type {Group} from '@src/types/onyx';
import {buildGroup, GROUP_ID, KUBA, ME, TERKA} from '../../utils/groupFixtures';
import type {GroupScreenMocks as Mocks} from '../../utils/groupScreenMocks';

let mockAreSessionsEnabled = true;
/** Whether the user is still on the screen, or has gone on to another one. */
let mockIsInFront = true;
let mockState: Partial<GroupState> = {};
let mockStart: Partial<GroupSessionStart> = {};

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
  '@components/FixedFooter',
  () => jest.requireActual<Mocks>(MOCKS).frame,
);
jest.mock('@components/FlatList', () => {
  const {FlatList} = jest.requireActual<{FlatList: ComponentType}>(
    'react-native',
  );
  return {__esModule: true, default: FlatList};
});
jest.mock('@components/Icon', () => jest.requireActual<Mocks>(MOCKS).nothing);
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock(
  '@components/ProfileImage',
  () => jest.requireActual<Mocks>(MOCKS).nothing,
);
jest.mock(
  '@components/SelectCircle',
  () => jest.requireActual<Mocks>(MOCKS).nothing,
);
jest.mock(
  '@components/Social/UserOverviewSkeleton',
  () => jest.requireActual<Mocks>(MOCKS).nothing,
);
jest.mock('@components/Alert', () => ({__esModule: true, default: jest.fn()}));
jest.mock(
  '@screens/ErrorScreen/NotFoundScreen',
  () => jest.requireActual<Mocks>(MOCKS).notFound,
);
jest.mock(
  '@hooks/useLocalize',
  () => jest.requireActual<Mocks>(MOCKS).localize,
);
jest.mock('@hooks/useGroupSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreSessionsEnabled,
}));
jest.mock('@hooks/useGroup', () => ({
  __esModule: true,
  default: () => mockState,
}));
jest.mock('@hooks/useGroupSessionStart', () => ({
  __esModule: true,
  default: () => mockStart,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));

const mockedAlert = jest.mocked(showAlert);
const mockedGoBack = jest.mocked(Navigation.goBack);
const submit = jest.fn<Promise<GroupSessionStartResult>, [string[]]>();

function hold(
  start: Partial<GroupSessionStart> = {},
  state: Partial<GroupState> & {group?: Group} = {},
): void {
  mockState = {
    status: 'ready',
    group: buildGroup(),
    userID: ME,
    isOffline: false,
    refresh: () => Promise.resolve(),
    ...state,
  };
  mockStart = {
    kind: 'start',
    friendIDs: [TERKA, KUBA],
    isPrivate: false,
    leaveNotice: undefined,
    isReady: true,
    isSending: false,
    errorKind: undefined,
    submit,
    ...start,
  };
}

const PROPS = {
  route: {key: 'k', name: 'n', params: {groupID: GROUP_ID}},
  navigation: {},
} as unknown as ComponentProps<typeof GroupStartSessionScreen>;
function tree() {
  return (
    <GroupStartSessionScreen
      route={PROPS.route}
      navigation={PROPS.navigation}
    />
  );
}
const tapStart = () =>
  act(async () => {
    fireEvent.press(screen.getByTestId('group-start-submit'));
  });
const toggle = (userID: string) =>
  fireEvent.press(screen.getByTestId(`group-start-friend-${userID}`));
const isDisabled = () =>
  !!(
    screen.getByTestId('group-start-submit').props as {
      accessibilityState: {disabled?: boolean};
    }
  ).accessibilityState.disabled;

beforeEach(() => {
  jest.clearAllMocks();
  mockAreSessionsEnabled = true;
  mockIsInFront = true;
  submit.mockResolvedValue('started');
  hold();
});

describe('who is coming', () => {
  it('has the friends by name, everybody ticked', async () => {
    render(tree());
    expect(
      screen
        .getAllByRole('checkbox')
        .map(row => [
          row.props.accessibilityLabel as string,
          (row.props.accessibilityState as {checked: boolean}).checked,
        ]),
    ).toEqual([
      ['Invite Kuba', true],
      ['Invite Terka', true],
    ]);
    expect(screen.getByTestId('group-start-note')).toHaveTextContent(
      /^Everyone in the crew can see that it's on and join\./,
    );
    await tapStart();
    expect(submit).toHaveBeenCalledWith([KUBA, TERKA]);
  });

  it('leaves out whoever is unticked, down to nobody', async () => {
    submit.mockResolvedValue('failed');
    render(tree());
    toggle(KUBA);
    await tapStart();
    expect(submit).toHaveBeenLastCalledWith([TERKA]);
    toggle(TERKA);
    await tapStart();
    expect(submit).toHaveBeenLastCalledWith([]);
    toggle(KUBA);
    await tapStart();
    expect(submit).toHaveBeenLastCalledWith([KUBA]);
  });

  it('ticks a friend who shows up while it is open, and nobody again', async () => {
    hold({friendIDs: [KUBA]});
    const {rerender} = render(tree());
    toggle(KUBA);
    hold({friendIDs: [KUBA, TERKA]});
    rerender(tree());
    await tapStart();
    expect(submit).toHaveBeenCalledWith([TERKA]);
  });

  it('warns that the group sees a private session too', () => {
    hold({isPrivate: true});
    const {unmount} = render(tree());
    expect(screen.getByTestId('group-start-private')).toHaveTextContent(
      /^Your new sessions are private\./,
    );
    unmount();
    hold({isPrivate: true, kind: 'bring'});
    render(tree());
    expect(screen.getByTestId('group-start-private')).toHaveTextContent(
      /^Your session is private\./,
    );
  });

  it('is not there without shared sessions', () => {
    mockAreSessionsEnabled = false;
    render(tree());
    expect(screen.getByTestId('not-found')).toBeTruthy();
  });
});

describe('starting', () => {
  it('works without a connection, and never goes back over the session', async () => {
    hold({}, {isOffline: true});
    render(tree());
    expect(isDisabled()).toBe(false);
    await tapStart();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(mockedGoBack).not.toHaveBeenCalled();
    expect(mockedAlert).not.toHaveBeenCalled();
  });

  it.each(['loading', 'failed'] as const)(
    'works when the group is %s',
    async status => {
      hold({friendIDs: []}, {status, group: undefined});
      render(tree());
      expect(screen.getByTestId(`group-start-${status}`)).toBeTruthy();
      await tapStart();
      expect(submit).toHaveBeenCalledWith([]);
    },
  );

  it('works with no friend in the group', async () => {
    hold({friendIDs: []});
    render(tree());
    expect(screen.getByTestId('group-start-no-friends')).toBeTruthy();
    await tapStart();
    expect(submit).toHaveBeenCalledWith([]);
  });

  it("waits for the user's own sessions, as on Home", async () => {
    hold({isReady: false});
    render(tree());
    await tapStart();
    expect(submit).not.toHaveBeenCalled();
    expect(mockedAlert).toHaveBeenCalledWith(
      'Sessions not loaded',
      expect.any(String),
    );
  });

  it('stays the same sheet while it closes, and starts one only once', async () => {
    let finish: (result: GroupSessionStartResult) => void = () => {};
    submit.mockReturnValue(
      new Promise(resolve => {
        finish = resolve;
      }),
    );
    const {rerender} = render(tree());
    await tapStart();
    // The session is on, so the button would now do something else.
    hold({kind: 'open', friendIDs: []});
    rerender(tree());
    expect(screen.getByText('Start')).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
    await tapStart();
    await act(async () => finish('started'));
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Start')).toBeTruthy();
  });

  it('says why the session itself did not start, and can be tried again', async () => {
    submit.mockImplementation(() => {
      hold({errorKind: 'unknown'});
      return Promise.resolve('failed');
    });
    const {rerender} = render(tree());
    await tapStart();
    rerender(tree());
    expect(screen.getByTestId('group-start-error')).toBeTruthy();
    await tapStart();
    expect(submit).toHaveBeenCalledTimes(2);
  });

  it('says what leaving another session means before the next tap agrees', async () => {
    submit.mockImplementation(() => {
      hold({leaveNotice: 'You leave the other one.'});
      return Promise.resolve('failed');
    });
    const {rerender} = render(tree());
    expect(screen.queryByTestId('group-start-leave')).toBeNull();
    await tapStart();
    rerender(tree());
    expect(screen.getByTestId('group-start-leave')).toHaveTextContent(
      'You leave the other one.',
    );
    expect(screen.queryByTestId('group-start-error')).toBeNull();
  });
});

describe('bringing the group into a session that is on', () => {
  beforeEach(() => hold({kind: 'bring'}));

  it("goes back to the group's page", async () => {
    submit.mockResolvedValue('brought');
    render(tree());
    expect(screen.getByText('Bring the crew in')).toBeTruthy();
    await tapStart();
    expect(submit).toHaveBeenCalledWith([KUBA, TERKA]);
    expect(mockedGoBack).toHaveBeenCalledWith(ROUTES.GROUP.getRoute(GROUP_ID));
    expect(mockedAlert).not.toHaveBeenCalled();
  });

  it('says so when it is on the page but the invites did not go out', async () => {
    submit.mockResolvedValue('not_invited');
    render(tree());
    await tapStart();
    expect(mockedAlert).toHaveBeenCalledWith(
      "We couldn't reach the others",
      expect.stringMatching(/^The session is on the page/),
    );
    expect(mockedGoBack).toHaveBeenCalledTimes(1);
  });

  it.each(['brought', 'not_invited'] as const)(
    'goes nowhere when the user has left before it was %s',
    async result => {
      let finish = () => {};
      submit.mockReturnValue(
        new Promise(resolve => {
          finish = () => resolve(result);
        }),
      );
      const {rerender} = render(tree());
      await tapStart();
      mockIsInFront = false;
      await act(async () => finish());
      expect(mockedGoBack).not.toHaveBeenCalled();
      // Friends who didn't get their invite are still worth a word.
      expect(mockedAlert).toHaveBeenCalledTimes(
        result === 'not_invited' ? 1 : 0,
      );

      // The sheet has the button that fits by now.
      hold({kind: 'open', friendIDs: []});
      rerender(tree());
      expect(screen.getByText('Open your session')).toBeTruthy();
    },
  );

  it('needs a connection', async () => {
    hold({kind: 'bring'}, {isOffline: true});
    render(tree());
    expect(isDisabled()).toBe(true);
    await tapStart();
    expect(submit).not.toHaveBeenCalled();
  });
});

describe('a session that cannot be shared here', () => {
  it('is only opened: there is nobody to pick', async () => {
    submit.mockResolvedValue('opened');
    hold({kind: 'open', isPrivate: true});
    render(tree());
    expect(screen.getByText('Open your session')).toBeTruthy();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByTestId('group-start-note')).toBeNull();
    expect(screen.queryByTestId('group-start-private')).toBeNull();
    await tapStart();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(mockedGoBack).not.toHaveBeenCalled();
  });
});

it('says when the group is gone', () => {
  hold({}, {status: 'gone', group: undefined});
  render(tree());
  expect(screen.getByTestId('group-gone')).toBeTruthy();
  expect(screen.queryByTestId('group-start-submit')).toBeNull();
});
