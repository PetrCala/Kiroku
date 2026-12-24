/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * The screen where the user picks their drinks among the ones nobody has
 * claimed (Sessions v2 W6b, RFC §7.4), in a live session and in one that has
 * ended, and what it says when someone else is faster.
 */
import {fireEvent, render, screen} from '@testing-library/react-native';
import React from 'react';
import Navigation from '@libs/Navigation/Navigation';
import ClaimDrinksScreen from '@screens/SharedSession/ClaimDrinksScreen';
import * as SharedSessionOps from '@userActions/SharedSessionOps';
import CONST from '@src/CONST';
import ONYXKEYS from '@src/ONYXKEYS';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession, SharedSession} from '@src/types/onyx';
import type {SessionEntry} from '@src/types/onyx/SessionEntries';

const SESSION_ID = '-Nshared1';
const ME = 'uid-me';
const SAM = 'uid-sam';
const START = 1_700_000_000_000;
const SHARED_KEY = `${ONYXKEYS.COLLECTION.SHARED_SESSION}${SESSION_ID}`;
const UNCLAIMED = CONST.SHARED_SESSION.UNCLAIMED_TARGET;

let mockOnyx: Record<string, unknown> = {};
let mockIsOffline = false;
let mockIsEnabled = true;
let mockStored: Record<string, Partial<DrinkingSession>> | undefined;

jest.mock('react-native-onyx', () => {
  const actual =
    jest.requireActual<Record<string, unknown>>('react-native-onyx');
  return {
    ...actual,
    __esModule: true,
    useOnyx: (key: string) => [mockOnyx[key]],
  };
});
jest.mock('@hooks/useNetwork', () => ({
  __esModule: true,
  default: () => ({isOffline: mockIsOffline}),
}));
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockIsEnabled,
}));
jest.mock('@context/global/FirebaseContext', () => ({
  useFirebase: () => ({auth: {currentUser: {uid: 'uid-me'}}}),
}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => new Proxy({}, {get: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({
  __esModule: true,
  default: () => ({text: '#000000'}),
}));
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {goBack: jest.fn(), navigate: jest.fn()},
}));
jest.mock('@hooks/useOpenSharedSession', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({useIsFocused: () => true}));
jest.mock('@hooks/useCurrentUserDrinkingSessions', () => ({
  __esModule: true,
  default: () => mockStored,
}));
jest.mock('@userActions/SharedSessionOps', () => ({
  claimEntries: jest.fn(),
  dismissSessionOpRejection: jest.fn(),
  markSessionOpRejectionTold: jest.fn(),
  hasRoomToClaim: jest.fn(() => true),
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/SelectCircle', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/FlexibleLoadingIndicator', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@components/HeaderWithBackButton', () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock('@screens/ErrorScreen/NotFoundScreen', () => {
  const {View} = require('react-native') as {
    View: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, default: () => <View testID="not-found" />};
});
jest.mock('@components/Text', () => {
  const {Text} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, default: Text};
});
type WithChildren = {children?: React.ReactNode};
jest.mock('@components/ScreenWrapper', () => ({
  __esModule: true,
  default: ({children}: WithChildren) => children,
}));
jest.mock('@components/ScrollView', () => ({
  __esModule: true,
  default: ({children}: WithChildren) => children,
}));
jest.mock('@components/BottomActionBar', () => ({
  __esModule: true,
  default: ({children}: WithChildren) => children,
}));
jest.mock('@components/Pressable', () => {
  const {TouchableOpacity} = require('react-native') as {
    TouchableOpacity: React.ComponentType<Record<string, unknown>>;
  };
  return {__esModule: true, PressableWithFeedback: TouchableOpacity};
});
jest.mock('@components/Button', () => {
  const {Text, TouchableOpacity} = require('react-native') as {
    Text: React.ComponentType<Record<string, unknown>>;
    TouchableOpacity: React.ComponentType<Record<string, unknown>>;
  };
  return {
    __esModule: true,
    default: ({
      text,
      onPress,
      isDisabled,
      testID,
    }: {
      text: string;
      onPress: () => void;
      isDisabled?: boolean;
      testID?: string;
    }) => (
      <TouchableOpacity
        accessibilityRole="button"
        onPress={onPress}
        disabled={isDisabled}
        testID={testID}>
        <Text>{text}</Text>
      </TouchableOpacity>
    ),
  };
});

function drink(overrides: Partial<SessionEntry> = {}): SessionEntry {
  return {
    ts: START,
    key: 'beer',
    count: 1,
    source: CONST.SESSION.ENTRY_SOURCE.PHONE,
    author_uid: SAM,
    target_uid: UNCLAIMED,
    created_at: START,
    ...overrides,
  };
}

const ENTRIES = {
  mine: drink({target_uid: ME}),
  one: drink(),
  two: drink({ts: START + 1000, count: 2}),
};

function hold(
  entries: Record<string, SessionEntry> = ENTRIES,
  overrides: Partial<SharedSession> = {},
): void {
  const status = CONST.SESSION.MEMBER_STATUS.ACTIVE;
  mockOnyx[SHARED_KEY] = {
    schema_version: CONST.SESSION.SCHEMA_VERSION,
    start_time: START,
    end_time: START,
    ongoing: true,
    timezone: 'Europe/Prague',
    admin_uid: SAM,
    members: {
      [SAM]: {role: CONST.SESSION.MEMBER_ROLE.ADMIN, status},
      [ME]: {role: CONST.SESSION.MEMBER_ROLE.MEMBER, status},
    },
    member_profiles: {[SAM]: {display_name: 'Sam', photo_url: ''}},
    entries,
    ...overrides,
  };
}

const screenProps = {
  route: {key: 'claim', name: 'claim', params: {sessionId: SESSION_ID}},
  navigation: {},
} as unknown as React.ComponentProps<typeof ClaimDrinksScreen>;
// eslint-disable-next-line react/jsx-props-no-spreading
const claimScreen = () => <ClaimDrinksScreen {...screenProps} />;
const tick = (id: string) =>
  fireEvent.press(screen.getByTestId(`claim-drink-${id}`));
const confirm = () =>
  fireEvent.press(screen.getByTestId('claim-drinks-confirm'));

beforeEach(() => {
  jest.clearAllMocks();
  mockOnyx = {};
  mockIsOffline = false;
  mockIsEnabled = true;
  mockStored = {[SESSION_ID]: {shared: true}};
});

describe('ClaimDrinksScreen', () => {
  it('claims the drinks the user ticks, and goes back', () => {
    hold();
    render(claimScreen());
    expect(screen.queryByTestId('claim-drink-mine')).toBeNull();
    confirm();
    expect(SharedSessionOps.claimEntries).not.toHaveBeenCalled();

    tick('one');
    tick('two');
    tick('one');
    expect(
      screen.getByText('sharedSessionClaims.claimCount:{"count":2}'),
    ).toBeTruthy();
    confirm();
    expect(SharedSessionOps.claimEntries).toHaveBeenCalledWith(SESSION_ID, [
      'two',
    ]);
    expect(Navigation.goBack).toHaveBeenCalledTimes(1);
    expect(Navigation.goBack).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_LIVE.getRoute(SESSION_ID),
    );
  });

  it('works the same in a session that has ended', () => {
    hold(ENTRIES, {ongoing: false});
    render(claimScreen());
    tick('one');
    confirm();
    expect(SharedSessionOps.claimEntries).toHaveBeenCalledWith(SESSION_ID, [
      'one',
    ]);
    expect(Navigation.goBack).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute(SESSION_ID),
    );
  });

  it('says who has a ticked drink someone else has claimed meanwhile, and leaves it out', () => {
    hold();
    render(claimScreen());
    tick('one');
    tick('two');
    hold({...ENTRIES, one: drink({target_uid: SAM})});
    screen.rerender(claimScreen());

    expect(
      screen.getByText(
        'sharedSessionOps.rejected.alreadyClaimed:{"displayName":"Sam"}',
      ),
    ).toBeTruthy();
    confirm();
    expect(SharedSessionOps.claimEntries).toHaveBeenCalledWith(SESSION_ID, [
      'two',
    ]);
  });

  it('drops a drink someone else has claimed that the user had not ticked', () => {
    hold();
    render(claimScreen());
    hold({...ENTRIES, one: drink({target_uid: SAM})});
    screen.rerender(claimScreen());
    expect(screen.queryByTestId('claim-drink-one')).toBeNull();
    expect(screen.getByTestId('claim-drink-two')).toBeTruthy();
  });

  it('tells of a claim the server refused, by name', () => {
    hold();
    mockOnyx[ONYXKEYS.SESSION_OP_REJECTIONS] = {
      op: {
        sessionId: SESSION_ID,
        type: CONST.SESSION_OP.TYPE.CLAIM_ENTRY,
        status: 409,
        code: CONST.SHARED_SESSION.OP_ERROR_CODE.ALREADY_CLAIMED,
        claimed_by: SAM,
        message: 'No',
        at: 1,
      },
    };
    render(claimScreen());
    expect(screen.getByTestId('session-op-rejection-toast')).toBeTruthy();
    expect(
      screen.getByText(
        'sharedSessionOps.rejected.alreadyClaimed:{"displayName":"Sam"}',
      ),
    ).toBeTruthy();
  });

  it('claims nothing past the limit of a session, and says so', () => {
    jest.mocked(SharedSessionOps.hasRoomToClaim).mockReturnValueOnce(false);
    hold();
    render(claimScreen());
    tick('two');
    confirm();
    expect(SharedSessionOps.claimEntries).not.toHaveBeenCalled();
    expect(Navigation.goBack).not.toHaveBeenCalled();
    expect(screen.getByTestId('claim-drinks-over-limit')).toBeTruthy();
    tick('one');
    expect(screen.queryByTestId('claim-drinks-over-limit')).toBeNull();
  });

  it('leaves out a drink whose removal can still be undone', () => {
    hold();
    mockOnyx[ONYXKEYS.HELD_DRINK_REMOVAL] = {
      id: 'one',
      userID: ME,
      sessionId: SESSION_ID,
      entryIds: ['one'],
      runID: 'run',
    };
    render(claimScreen());
    expect(screen.queryByTestId('claim-drink-one')).toBeNull();
    expect(screen.getByTestId('claim-drink-two')).toBeTruthy();
  });

  it('says when there is nothing left, and when it cannot tell', () => {
    hold({mine: ENTRIES.mine});
    render(claimScreen());
    expect(screen.getByTestId('claim-drinks-empty')).toBeTruthy();
    expect(screen.queryByTestId('claim-drinks-confirm')).toBeNull();

    mockOnyx = {};
    screen.rerender(claimScreen());
    expect(screen.getByTestId('claim-drinks-loading')).toBeTruthy();
    mockIsOffline = true;
    screen.rerender(claimScreen());
    expect(screen.getByTestId('claim-drinks-offline')).toBeTruthy();
  });

  it('has nothing for someone who is out of the session', () => {
    mockStored = {
      [SESSION_ID]: {
        shared: true,
        member_status: CONST.SESSION.MEMBER_STATUS.LEFT,
      },
    };
    render(claimScreen());
    expect(screen.getByTestId('claim-drinks-former')).toBeTruthy();
    expect(screen.queryByTestId('claim-drinks-confirm')).toBeNull();
  });

  it('is not there with the flag off', () => {
    mockIsEnabled = false;
    hold();
    render(claimScreen());
    expect(screen.getByTestId('not-found')).toBeTruthy();
    expect(screen.queryByTestId('claim-drink-one')).toBeNull();
  });
});
