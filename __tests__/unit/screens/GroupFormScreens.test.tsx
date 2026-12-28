/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Making a group and changing its name and picture (docs/groups.md, 4.2 and
 * 4.7): what's sent, where it leads, and what's said when it doesn't work.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps} from 'react';
import type {GroupState} from '@hooks/useGroup';
import HttpsError from '@libs/Errors/HttpsError';
import Navigation from '@libs/Navigation/Navigation';
import CreateGroupScreen from '@screens/Groups/CreateGroupScreen';
import EditGroupScreen from '@screens/Groups/EditGroupScreen';
import {updateGroup} from '@userActions/Group';
import {createGroup} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import {buildGroup, GROUP_ID, KUBA, ME} from '../../utils/groupFixtures';
import {buildGroupState} from '../../utils/groupScreenMocks';
import type {GroupScreenMocks as Mocks} from '../../utils/groupScreenMocks';
import {buildPlus} from '../../utils/plusFixtures';
import type {PlusFixtures} from '../../utils/plusFixtures';

let mockAreGroupsEnabled = true;
/** Whether the user is still on the screen, or has gone on to another one. */
let mockIsInFront = true;
let mockIsOffline = false;
let mockState: GroupState;
let mockPlus = buildPlus({isPlanOn: false});
/** The groups they've started. */
let mockOwnGroupCount = 0;

function mockPart(name: keyof Mocks) {
  return jest.requireActual<Mocks>('../../utils/groupScreenMocks')[name];
}
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useNavigation: () => ({isFocused: () => mockIsInFront}),
  useIsFocused: () => mockIsInFront,
}));
jest.mock('@hooks/usePlus', () => ({
  __esModule: true,
  default: () => mockPlus,
}));
jest.mock(
  '@components/PlusLimitSheet',
  () =>
    jest.requireActual<PlusFixtures>('../../utils/plusFixtures').limitSheetMock,
);
jest.mock('@hooks/useGroupList', () => ({
  __esModule: true,
  default: () => ({
    groups: Array.from({length: mockOwnGroupCount}, (_group, index) => ({
      groupID: `own-${index}`,
      role: 'owner',
    })),
  }),
}));
jest.mock('@components/Button', () => mockPart('button'));
jest.mock('@components/FixedFooter', () => mockPart('frame'));
jest.mock('@components/FlexibleLoadingIndicator', () => mockPart('nothing'));
jest.mock('@components/HeaderWithBackButton', () => mockPart('header'));
jest.mock('@components/Pressable', () => mockPart('pressable'));
jest.mock('@components/ScreenWrapper', () => mockPart('frame'));
jest.mock('@components/TextInput', () => mockPart('textInput'));
jest.mock('@hooks/useLocalize', () => mockPart('localize'));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => mockPart('notFound'));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockAreGroupsEnabled,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useGroup', () => ({
  __esModule: true,
  default: () => mockState,
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn(), goBack: jest.fn(), replaceAndOpen: jest.fn()},
}));
jest.mock('@userActions/Group', () => ({
  getGroupErrorKind: (error: {kind: string}) => error.kind,
  updateGroup: jest.fn(),
}));
let mockNextID = 0;
jest.mock('@userActions/GroupMembership', () => ({
  createGroup: jest.fn(),
  generateGroupID: () => {
    mockNextID += 1;
    return `new-${mockNextID}`;
  },
}));

const mockedCreate = jest.mocked(createGroup);
const mockedUpdate = jest.mocked(updateGroup);
const mockedGoBack = jest.mocked(Navigation.goBack);
const mockedReplaceAndOpen = jest.mocked(Navigation.replaceAndOpen);

const EDIT_PROPS = {
  route: {key: 'k', name: 'n', params: {groupID: GROUP_ID}},
  navigation: {},
} as unknown as ComponentProps<typeof EditGroupScreen>;
const openEdit = () =>
  render(
    <EditGroupScreen
      route={EDIT_PROPS.route}
      navigation={EDIT_PROPS.navigation}
    />,
  );

const typeName = (name: string) =>
  fireEvent.changeText(screen.getByTestId('group-name'), name);
const submit = () =>
  act(async () => {
    fireEvent.press(screen.getByTestId('group-form-submit'));
  });
const isPicked = (icon: string) =>
  (
    screen.getByTestId(`group-icon-${icon}`).props as {
      accessibilityState: {checked: boolean};
    }
  ).accessibilityState.checked;

beforeEach(() => {
  jest.clearAllMocks();
  mockAreGroupsEnabled = true;
  mockIsInFront = true;
  mockIsOffline = false;
  mockPlus = buildPlus({isPlanOn: false});
  mockOwnGroupCount = 0;
  mockState = buildGroupState(buildGroup(), KUBA);
  mockedCreate.mockImplementation(({groupID}) => Promise.resolve(groupID));
  mockedUpdate.mockResolvedValue(undefined);
});

describe('a new group', () => {
  it('starts with a picture that is not a drink', () => {
    render(<CreateGroupScreen />);
    const icons = Object.keys(CONST.GROUP.ICONS);
    expect(screen.getAllByRole('radio')).toHaveLength(icons.length);
    const picked = icons.filter(isPicked);
    expect(picked).toHaveLength(1);
    expect(CONST.GROUP.DRINK_ICONS).not.toContain(picked[0]);
  });

  it('is made, and leads to inviting with its page behind', async () => {
    render(<CreateGroupScreen />);
    typeName('Pivaři');
    fireEvent.press(screen.getByTestId('group-icon-owl'));
    expect(isPicked('owl')).toBe(true);
    await submit();

    expect(mockedCreate).toHaveBeenCalledTimes(1);
    const {groupID, ...sent} = mockedCreate.mock.calls[0][0];
    expect(sent).toEqual({name: 'Pivaři', icon: 'owl'});
    expect(mockedReplaceAndOpen.mock.calls).toEqual([
      [ROUTES.GROUP.getRoute(groupID), ROUTES.GROUP_INVITE.getRoute(groupID)],
    ]);
  });

  it('leads nowhere when the user has left before it was made', async () => {
    let answer = () => {};
    mockedCreate.mockImplementation(
      ({groupID}) =>
        new Promise(resolve => {
          answer = () => resolve(groupID);
        }),
    );
    render(<CreateGroupScreen />);
    typeName('Pivaři');
    await submit();
    expect(mockedCreate).toHaveBeenCalledTimes(1);

    mockIsInFront = false;
    await act(async () => answer());
    expect(mockedReplaceAndOpen).not.toHaveBeenCalled();
    expect(mockedGoBack).not.toHaveBeenCalled();
  });

  it('needs a name, and says so only when asked to make it', async () => {
    render(<CreateGroupScreen />);
    expect(screen.queryByTestId('group-name-error')).toBeNull();
    typeName('   ');
    await submit();
    expect(screen.getByTestId('group-name-error')).toHaveTextContent(
      'Give the crew a name.',
    );
    expect(mockedCreate).not.toHaveBeenCalled();

    typeName('P');
    expect(screen.queryByTestId('group-name-error')).toBeNull();
  });

  it('says that a name is too long while it is typed', async () => {
    render(<CreateGroupScreen />);
    typeName('a'.repeat(CONST.GROUP.NAME_MAX_LENGTH + 1));
    expect(screen.getByTestId('group-name-error')).toHaveTextContent('30', {
      exact: false,
    });
    await submit();
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it('keeps its id when it is tried again', async () => {
    mockedCreate.mockRejectedValueOnce({kind: 'unknown'});
    render(<CreateGroupScreen />);
    typeName('Pivaři');
    await submit();
    expect(screen.getByTestId('group-form-error')).toHaveTextContent(
      "Couldn't create the crew. Try again.",
    );
    expect(mockedReplaceAndOpen).not.toHaveBeenCalled();

    await submit();
    expect(mockedCreate).toHaveBeenCalledTimes(2);
    expect(mockedCreate.mock.calls[1][0]).toEqual(
      mockedCreate.mock.calls[0][0],
    );
  });

  it('says why when the server knows', async () => {
    mockedCreate.mockRejectedValueOnce({kind: 'too_many_groups'});
    render(<CreateGroupScreen />);
    typeName('Pivaři');
    await submit();
    expect(screen.getByTestId('group-form-error')).toHaveTextContent(
      /Leave one first/,
    );
  });

  it('puts a word the server refuses under the name', async () => {
    mockedCreate.mockRejectedValueOnce({kind: 'profanity'});
    render(<CreateGroupScreen />);
    typeName('Pivaři');
    await submit();
    expect(screen.queryByTestId('group-form-error')).toBeNull();
    expect(screen.getByTestId('group-name-error')).toBeTruthy();
    typeName('Pivaři 2');
    expect(screen.queryByTestId('group-name-error')).toBeNull();
  });

  it('is not made without a connection', async () => {
    mockIsOffline = true;
    render(<CreateGroupScreen />);
    typeName('Pivaři');
    await submit();
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it('is not there with groups off', () => {
    mockAreGroupsEnabled = false;
    render(<CreateGroupScreen />);
    expect(screen.getByTestId('not-found')).toBeTruthy();
  });
});

describe('a new group that takes Kiroku Plus', () => {
  /** What the server says to one group too many. */
  const refusal = new HttpsError({
    message: 'conflict',
    status: CONST.HTTP_STATUS.CONFLICT.toString(),
    data: {reason: 'plus_limit', feature: 'OWN_CREWS', limit: 1},
  });

  beforeEach(() => {
    mockPlus = buildPlus();
  });

  it('is not sent when the app knows there is no room', async () => {
    mockOwnGroupCount = 1;
    render(<CreateGroupScreen />);
    typeName('Pivaři');
    await submit();
    expect(mockedCreate).not.toHaveBeenCalled();
    expect(screen.getByTestId('limit-sheet')).toHaveTextContent('OWN_CREWS 1');
    expect(screen.queryByTestId('group-form-error')).toBeNull();
  });

  it('is made by itself when they come back with Plus', async () => {
    jest.useFakeTimers();
    mockedCreate.mockRejectedValueOnce(refusal);
    const {rerender} = render(<CreateGroupScreen />);
    typeName('Pivaři');
    await submit();
    expect(screen.getByTestId('limit-sheet')).toHaveTextContent('OWN_CREWS 1');
    expect(screen.queryByTestId('group-form-error')).toBeNull();

    fireEvent.press(screen.getByTestId('limit-see-plus'));
    mockIsInFront = false;
    rerender(<CreateGroupScreen />);
    mockPlus = buildPlus({hasPlus: true});
    mockIsInFront = true;
    rerender(<CreateGroupScreen />);
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(mockedCreate).toHaveBeenCalledTimes(2);
    // The same group, so a lost answer can't make two.
    expect(mockedCreate.mock.calls[1]).toEqual(mockedCreate.mock.calls[0]);
    expect(mockedReplaceAndOpen).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});

describe('changing a group', () => {
  it('sends only what is different, and goes back', async () => {
    openEdit();
    expect(screen.getByTestId('group-name').props.value).toBe('Pivaři');
    expect(isPicked('fox')).toBe(true);
    typeName('Čtvrteční pivo');
    await submit();
    expect(mockedUpdate).toHaveBeenCalledWith(GROUP_ID, {
      name: 'Čtvrteční pivo',
    });
    expect(mockedGoBack).toHaveBeenCalledWith(
      ROUTES.GROUP_SETTINGS.getRoute(GROUP_ID),
    );
  });

  it('leads nowhere when the user has left before it was saved', async () => {
    let answer = () => {};
    mockedUpdate.mockReturnValue(
      new Promise(resolve => {
        answer = resolve;
      }),
    );
    openEdit();
    typeName('Čtvrteční pivo');
    await submit();
    mockIsInFront = false;
    await act(async () => answer());
    expect(mockedGoBack).not.toHaveBeenCalled();
  });

  it('sends a picture by itself', async () => {
    openEdit();
    fireEvent.press(screen.getByTestId('group-icon-owl'));
    await submit();
    expect(mockedUpdate).toHaveBeenCalledWith(GROUP_ID, {icon: 'owl'});
  });

  it('sends nothing when nothing changed', async () => {
    openEdit();
    fireEvent.press(screen.getByTestId('group-icon-owl'));
    fireEvent.press(screen.getByTestId('group-icon-fox'));
    await submit();
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(mockedGoBack).toHaveBeenCalledTimes(1);
  });

  it('stays, and says so, when it is not saved', async () => {
    mockedUpdate.mockRejectedValue({kind: 'unknown'});
    openEdit();
    typeName('Jiné');
    await submit();
    expect(screen.getByTestId('group-form-error')).toHaveTextContent(
      "Couldn't save the change. Try again.",
    );
    expect(mockedGoBack).not.toHaveBeenCalled();
  });

  it('keeps a picture that this app does not know', async () => {
    mockState = buildGroupState(buildGroup({icon: 'narwhal'}), KUBA);
    openEdit();
    typeName('Jiné');
    await submit();
    expect(mockedUpdate).toHaveBeenCalledWith(GROUP_ID, {name: 'Jiné'});
  });

  it('is for admins', () => {
    mockState = buildGroupState(buildGroup(), ME);
    openEdit();
    expect(screen.getByTestId('group-not-allowed')).toHaveTextContent(
      "Your role in the crew doesn't allow that.",
    );
    expect(screen.queryByTestId('group-name')).toBeNull();
  });

  it('waits for the group, and says when it is gone or did not come', () => {
    mockState = buildGroupState(undefined, KUBA);
    openEdit();
    expect(screen.getByTestId('group-loading')).toBeTruthy();

    mockState = {...mockState, status: 'gone'};
    screen.rerender(
      <EditGroupScreen
        route={EDIT_PROPS.route}
        navigation={EDIT_PROPS.navigation}
      />,
    );
    expect(screen.getByTestId('group-gone')).toBeTruthy();

    mockState = {...mockState, status: 'failed', errorKind: 'unknown'};
    screen.rerender(
      <EditGroupScreen
        route={EDIT_PROPS.route}
        navigation={EDIT_PROPS.navigation}
      />,
    );
    expect(screen.getByTestId('group-failed')).toBeTruthy();
  });

  it('is not there with groups off', () => {
    mockAreGroupsEnabled = false;
    openEdit();
    expect(screen.getByTestId('not-found')).toBeTruthy();
  });
});
