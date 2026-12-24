/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * Joining a group by its link or an invite (docs/groups.md, 4.5): what's said
 * before the join, signed in and out, where the join leads, and every way it
 * can't happen.
 */
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import type {ComponentProps} from 'react';
import Navigation from '@libs/Navigation/Navigation';
import JoinGroupScreen from '@screens/Groups/JoinGroupScreen';
import {
  clearPendingInvite,
  stashPendingInvite,
} from '@userActions/FriendInvite';
import {
  fetchGroupCodePreview,
  fetchGroupInvitePreview,
  joinGroup,
  respondToGroupInvite,
} from '@userActions/GroupMembership';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {GroupPreview} from '@src/types/onyx';
import {GROUP_ID, KUBA, TERKA} from '../../utils/groupFixtures';
import type {GroupScreenMocks as Mocks} from '../../utils/groupScreenMocks';

const CODE = 'k7qx2mabcd';
const LINK = {code: 'K7QX2MABCD'};
const INVITE = {groupID: GROUP_ID};

let mockAreGroupsEnabled = true;
/** Whether the user is still on the screen, or has gone on to another one. */
let mockIsInFront = true;
let mockIsOffline = false;
let mockUserID: string | undefined = 'me';
let mockOnyx: Record<string, unknown> = {};
let mockNames: Record<string, string> = {};

function mockPart(name: keyof Mocks) {
  return jest.requireActual<Mocks>('../../utils/groupScreenMocks')[name];
}
jest.mock('@react-navigation/native', () => ({
  __esModule: true,
  useIsFocused: () => mockIsInFront,
}));
jest.mock('@components/Button', () => mockPart('button'));
jest.mock('@components/FixedFooter', () => mockPart('frame'));
jest.mock('@components/Icon', () => mockPart('nothing'));
jest.mock('@components/Icon/KirokuIcons', () => ({}));
jest.mock('@components/Pressable', () => mockPart('pressable'));
jest.mock('@components/ProfileImage', () => mockPart('nothing'));
jest.mock('@components/Skeleton', () => mockPart('nothing'));
jest.mock('@components/HeaderWithBackButton', () => mockPart('header'));
jest.mock('@components/ScreenWrapper', () => mockPart('frame'));
jest.mock('@components/Social/InviteAppDownloadButtons', () =>
  mockPart('nothing'),
);
jest.mock('@hooks/useLocalize', () => mockPart('localize'));
jest.mock('@hooks/useGroupsEnabled', () => ({
  __esModule: true,
  default: () => mockAreGroupsEnabled,
}));
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useFriendsData', () => ({
  __esModule: true,
  default: (friendIDs: string[]) => ({
    profileList: Object.fromEntries(
      friendIDs
        .filter(id => !!mockNames[id])
        .map(id => [id, {display_name: mockNames[id]}]),
    ),
    isLoading: false,
  }),
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({
    auth: {currentUser: mockUserID ? {uid: mockUserID} : null},
  }),
}));
jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key], {status: 'loaded'}],
  };
});
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {
    navigate: jest.fn(),
    goBack: jest.fn(),
    popToTabs: jest.fn(),
  },
}));
jest.mock('@userActions/FriendInvite', () => ({
  __esModule: true,
  stashPendingInvite: jest.fn(),
  clearPendingInvite: jest.fn(),
}));
jest.mock('@userActions/Group', () => ({
  getGroupErrorKind: (error: {kind: string}) => error.kind,
}));
jest.mock('@userActions/GroupMembership', () => ({
  fetchGroupCodePreview: jest.fn(),
  fetchGroupInvitePreview: jest.fn(),
  joinGroup: jest.fn(),
  respondToGroupInvite: jest.fn(),
}));

const mockedCodePreview = jest.mocked(fetchGroupCodePreview);
const mockedInvitePreview = jest.mocked(fetchGroupInvitePreview);
const mockedJoin = jest.mocked(joinGroup);
const mockedRespond = jest.mocked(respondToGroupInvite);

const PREVIEW: GroupPreview = {
  name: 'Pivaři',
  icon: 'fox',
  member_count: 7,
  friend_ids: [KUBA, TERKA, 'eva', 'jan'],
};

function buildElement(params: {code: string} | {groupID: string}) {
  const props = {
    route: {key: 'k', name: 'n', params},
    navigation: {},
  } as unknown as ComponentProps<typeof JoinGroupScreen>;
  // The props are a union over two screens, which JSX can't spread by itself.
  return React.createElement(JoinGroupScreen, props);
}
async function open(params: {code: string} | {groupID: string} = LINK) {
  render(buildElement(params));
  await act(async () => {});
}
const refresh = (params: {code: string} | {groupID: string} = LINK) =>
  screen.rerender(buildElement(params));
const press = (testID: string) =>
  act(async () => {
    fireEvent.press(screen.getByTestId(testID));
  });
const expectNothingOpened = () => {
  expect(Navigation.popToTabs).not.toHaveBeenCalled();
  expect(Navigation.navigate).not.toHaveBeenCalled();
};
const expectGroupOpened = (groupID: string) => {
  expect(Navigation.popToTabs).toHaveBeenCalledTimes(1);
  expect(Navigation.navigate).toHaveBeenCalledWith(
    ROUTES.GROUP.getRoute(groupID),
  );
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAreGroupsEnabled = true;
  mockIsInFront = true;
  mockIsOffline = false;
  mockUserID = 'me';
  mockOnyx = {};
  mockNames = {[KUBA]: 'Kuba', [TERKA]: 'Terka'};
  mockedCodePreview.mockResolvedValue(PREVIEW);
  mockedInvitePreview.mockResolvedValue(PREVIEW);
  mockedJoin.mockResolvedValue(GROUP_ID);
  mockedRespond.mockResolvedValue(undefined);
});

describe('signed in', () => {
  it('says what the user is about to join, and what the others will see', async () => {
    await open();
    expect(mockedCodePreview).toHaveBeenCalledWith(CODE, true);
    expect(screen.getByTestId('group-join-title')).toHaveTextContent(
      'Join Pivaři?',
    );
    expect(
      screen.getByText(
        '7 people. Kuba, Terka and 2 other friends of yours are in it.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Everyone in the crew will see your name and photo. Your sessions stay with your friends.',
      ),
    ).toBeTruthy();
    expect(screen.getByTestId('group-join-friends')).toBeTruthy();
    expect(mockedJoin).not.toHaveBeenCalled();
  });

  it('gives only the number of people when none is a friend or has a name', async () => {
    mockedCodePreview.mockResolvedValue({...PREVIEW, friend_ids: ['eva']});
    await open();
    expect(screen.getByText('7 people.')).toBeTruthy();
  });

  it('joins by the link and opens the group', async () => {
    await open();
    await press('group-join-button');
    expect(mockedJoin).toHaveBeenCalledWith(CODE);
    expectGroupOpened(GROUP_ID);
  });

  it('accepts an invite and opens the group', async () => {
    await open(INVITE);
    expect(mockedInvitePreview).toHaveBeenCalledWith(GROUP_ID);
    await press('group-join-button');
    expect(mockedRespond).toHaveBeenCalledWith(GROUP_ID, true);
    expectGroupOpened(GROUP_ID);
  });

  it('leaves an invite as it is on Not now', async () => {
    await open(INVITE);
    await press('group-join-not-now');
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
    expect(mockedRespond).not.toHaveBeenCalled();
  });

  it('has a way to report an invite, and none on a link', async () => {
    await open(INVITE);
    await press('group-join-report');
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.GROUP_REPORT.getRoute(GROUP_ID),
    );
    expect(mockedRespond).not.toHaveBeenCalled();
    screen.unmount();

    await open(LINK);
    expect(screen.queryByTestId('group-join-report')).toBeNull();
  });

  it('opens the group of somebody who is in it already', async () => {
    mockedCodePreview.mockResolvedValue({...PREVIEW, group_id: GROUP_ID});
    await open();
    expect(screen.queryByTestId('group-join-button')).toBeNull();
    expectGroupOpened(GROUP_ID);
  });

  it('opens the group of an invite answered before', async () => {
    mockedInvitePreview.mockRejectedValue({kind: 'not_found'});
    mockOnyx = {
      [ONYXKEYS.GROUP_LIST]: {
        groups: {[GROUP_ID]: {name: 'Pivaři', icon: 'fox'}},
      },
    };
    await open(INVITE);
    expect(screen.queryByTestId('group-join-gone')).toBeNull();
    expectGroupOpened(GROUP_ID);
  });

  it('forgets the link that was kept through sign-up', async () => {
    mockOnyx = {
      [ONYXKEYS.PENDING_FRIEND_INVITE]: {
        code: CODE,
        kind: CONST.FRIEND_INVITE.PENDING_KIND.GROUP,
      },
    };
    await open();
    expect(clearPendingInvite).toHaveBeenCalledTimes(1);
  });
});

describe('an answer after the user has gone on to something else', () => {
  it.each([
    ['a link', LINK, () => mockedJoin],
    ['an invite', INVITE, () => mockedRespond],
  ])(
    'to %s closes and opens nothing until they come back',
    async (_what, params, getRequest) => {
      let answer = () => {};
      getRequest().mockReturnValue(
        new Promise<never>(resolve => {
          answer = () => resolve(GROUP_ID as never);
        }),
      );
      await open(params);
      await press('group-join-button');

      mockIsInFront = false;
      await act(async () => answer());
      expectNothingOpened();
      // The list hears of the group too, which opens it no more than the answer.
      mockOnyx = {
        [ONYXKEYS.GROUP_LIST]: {
          groups: {[GROUP_ID]: {name: 'Pivaři', icon: 'fox'}},
        },
      };
      refresh(params);
      expectNothingOpened();

      mockIsInFront = true;
      refresh(params);
      expectGroupOpened(GROUP_ID);
    },
  );

  it('opens nothing once the screen is closed', async () => {
    let answer = () => {};
    mockedJoin.mockReturnValue(
      new Promise(resolve => {
        answer = () => resolve(GROUP_ID);
      }),
    );
    await open();
    await press('group-join-button');
    mockIsInFront = false;
    screen.unmount();
    await act(async () => answer());
    expectNothingOpened();
  });

  it('that they are in the group already waits for them as well', async () => {
    mockedCodePreview.mockResolvedValue({...PREVIEW, group_id: GROUP_ID});
    mockIsInFront = false;
    await open();
    expectNothingOpened();
    mockIsInFront = true;
    refresh();
    expectGroupOpened(GROUP_ID);
  });
});

describe('what stops a join', () => {
  it('is a link or an invite that leads nowhere', async () => {
    mockedCodePreview.mockRejectedValue({kind: 'not_found'});
    await open();
    expect(screen.getByTestId('group-join-gone')).toHaveTextContent(
      /^This link doesn't work any more.*Ask for a new one\.$/,
    );

    screen.unmount();
    mockedInvitePreview.mockRejectedValue({kind: 'not_found'});
    await open(INVITE);
    expect(screen.getByTestId('group-join-gone')).toHaveTextContent(
      /This invite is closed/,
    );
  });

  it('is a link that dies between opening it and joining', async () => {
    mockedJoin.mockRejectedValue({kind: 'not_found'});
    await open();
    await press('group-join-button');
    expect(screen.getByTestId('group-join-gone')).toBeTruthy();
    expect(Navigation.popToTabs).not.toHaveBeenCalled();
  });

  it('is a full group, before the join or at it', async () => {
    mockedCodePreview.mockResolvedValue({
      ...PREVIEW,
      member_count: CONST.GROUP.MAX_MEMBERS,
    });
    await open();
    expect(screen.getByTestId('group-join-full')).toBeTruthy();
    expect(screen.queryByTestId('group-join-button')).toBeNull();

    screen.unmount();
    mockedRespond.mockRejectedValue({kind: 'full'});
    await open(INVITE);
    await press('group-join-button');
    expect(screen.getByTestId('group-join-full')).toBeTruthy();
  });

  it('is too many groups, or anything else, said above the button', async () => {
    mockedJoin.mockRejectedValueOnce({kind: 'too_many_groups'});
    await open();
    await press('group-join-button');
    expect(screen.getByTestId('group-join-message')).toHaveTextContent(
      "You can't be in any more crews. Leave one first.",
    );

    mockedJoin.mockRejectedValueOnce({kind: 'unknown'});
    await press('group-join-button');
    expect(screen.getByTestId('group-join-message')).toHaveTextContent(
      "Couldn't join. Try again.",
    );
    expect(screen.getByTestId('group-join-button')).toBeEnabled();
  });

  it('is no connection, before the preview or after', async () => {
    mockIsOffline = true;
    await open();
    expect(screen.getByTestId('group-join-failed')).toBeTruthy();
    expect(screen.queryByTestId('group-join-retry')).toBeNull();
    expect(mockedCodePreview).not.toHaveBeenCalled();

    screen.unmount();
    mockIsOffline = false;
    await open();
    expect(screen.getByTestId('group-join-button')).toBeEnabled();
    mockIsOffline = true;
    refresh();
    expect(screen.getByTestId('group-join-button')).toBeDisabled();
    expect(screen.getByTestId('group-join-message')).toHaveTextContent(
      "You're offline. Connect and try again.",
    );
  });

  it('can be tried again when the preview failed', async () => {
    mockedCodePreview.mockRejectedValueOnce({kind: 'unknown'});
    await open();
    expect(screen.getByTestId('group-join-failed')).toHaveTextContent(
      /^Couldn't load this crew.*Something went wrong\. Try again\.$/,
    );
    await press('group-join-retry');
    expect(screen.getByTestId('group-join-button')).toBeTruthy();
  });

  it('is groups being off, which keeps nothing', async () => {
    mockAreGroupsEnabled = false;
    mockUserID = undefined;
    await open();
    expect(screen.getByTestId('group-join-unavailable')).toBeTruthy();
    expect(stashPendingInvite).not.toHaveBeenCalled();
    expect(mockedCodePreview).not.toHaveBeenCalled();
  });
});

describe('signed out', () => {
  beforeEach(() => {
    mockUserID = undefined;
    mockedCodePreview.mockResolvedValue({name: 'Pivaři', icon: 'fox'});
  });

  it('shows the name, keeps the link and leads to signing in', async () => {
    await open();
    expect(mockedCodePreview).toHaveBeenCalledWith(CODE, false);
    expect(screen.getByTestId('group-join-title')).toHaveTextContent(
      'Join Pivaři?',
    );
    expect(screen.queryByText(/people|person/)).toBeNull();
    expect(stashPendingInvite).toHaveBeenCalledWith(CODE, 'group');

    await press('group-join-sign-in');
    expect(Navigation.navigate).toHaveBeenCalledWith(ROUTES.AUTH);
  });

  it('says so when the link leads nowhere', async () => {
    await open({code: '??'});
    expect(screen.getByTestId('group-join-gone')).toBeTruthy();
    expect(stashPendingInvite).not.toHaveBeenCalled();
  });
});
