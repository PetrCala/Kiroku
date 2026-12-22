/* eslint-disable @typescript-eslint/naming-convention -- jest mock factory keys (__esModule) are dictated by Node module shape */

/**
 * A session's row in a list: what it opens, what it says to a screen reader,
 * and the two ways to its actions that don't take a swipe. The swipe itself is
 * in the web suite (`session-delete.spec`), where there's a pointer to drag.
 */
import React from 'react';
import {act, fireEvent, render, screen} from '@testing-library/react-native';
import DrinkingSessionOverview from '@components/DrinkingSessionOverview';
import type DrinkingSessionOverviewProps from '@components/DrinkingSessionOverview/types';
import {buildDrinkProfile} from '@libs/DrinkRanking';
import Navigation from '@libs/Navigation/Navigation';
import * as DS from '@userActions/DrinkingSession';
import * as SessionDelete from '@userActions/SessionDelete';
import CONST from '@src/CONST';
import ROUTES from '@src/ROUTES';
import type {DrinkingSession} from '@src/types/onyx';

// The row slides on the UI thread, which a test doesn't have.
jest.mock('react-native-worklets', () =>
  jest.requireActual<Record<string, unknown>>(
    'react-native-worklets/lib/module/mock',
  ),
);
jest.mock('react-native-onyx', () => ({
  __esModule: true,
  useOnyx: () => [undefined, {status: 'loaded'}],
  default: {
    connect: jest.fn(),
    connectWithoutView: jest.fn(),
    merge: jest.fn(),
  },
}));
jest.mock('@hooks/useThemeStyles', () => ({
  __esModule: true,
  default: () => ({}),
}));
jest.mock('@hooks/useStyleUtils', () => ({
  __esModule: true,
  default: () => ({getColorAccentRowStyle: () => ({})}),
}));
jest.mock('@hooks/useTheme', () => ({__esModule: true, default: () => ({})}));
jest.mock('@hooks/useLocalize', () => ({
  __esModule: true,
  default: () => ({
    translate: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
  }),
}));
let mockIsLeaving = false;
jest.mock('@hooks/useIsLeavingSession', () => ({
  __esModule: true,
  default: () => mockIsLeaving,
}));
const mockPreferences = {
  drinks_to_units: {beer: 1, wine: 1.5},
  units_to_colors: {yellow: 3, orange: 6},
};
jest.mock('@hooks/useCurrentUserPreferences', () => ({
  __esModule: true,
  default: () => mockPreferences,
}));
let mockAreSharedSessionsOn = true;
jest.mock('@hooks/useSharedSessionsEnabled', () => ({
  __esModule: true,
  default: () => mockAreSharedSessionsOn,
}));
// The question before a shared session goes, and its yes.
type ConfirmProps = {
  isVisible: boolean;
  prompt: string;
  onConfirm: () => void;
};
let mockConfirm: ConfirmProps | undefined;
jest.mock('@components/ConfirmModal', () => ({
  __esModule: true,
  default: (props: ConfirmProps) => {
    mockConfirm = props;
    return null;
  },
}));
jest.mock('@components/Icon', () => ({__esModule: true, default: () => null}));
jest.mock('@components/Text', () => {
  const {Text} = jest.requireActual<{Text: React.ComponentType}>(
    'react-native',
  );
  return {__esModule: true, default: Text};
});
jest.mock('@components/Button', () => {
  const {Text} = jest.requireActual<{
    Text: React.ComponentType<Record<string, unknown>>;
  }>('react-native');
  return {
    __esModule: true,
    default: ({text, onPress}: {text: string; onPress: () => void}) => (
      <Text onPress={onPress}>{text}</Text>
    ),
  };
});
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
jest.mock('@libs/Navigation/Navigation', () => ({
  __esModule: true,
  default: {navigate: jest.fn()},
}));
jest.mock('@userActions/DrinkingSession', () => ({
  __esModule: true,
  navigateToEditSessionScreen: jest.fn(() => Promise.resolve()),
  navigateToOngoingSessionScreen: jest.fn(),
  updateLocalData: jest.fn(() => Promise.resolve()),
}));
jest.mock('@userActions/SessionDelete', () => ({
  __esModule: true,
  holdSessionDelete: jest.fn(),
}));

const session = {
  schema_version: 2,
  name: 'Advent market',
  type: CONST.SESSION.TYPES.LIVE,
  // 20:14 in Prague.
  start_time: Date.UTC(2026, 11, 11, 19, 14),
  end_time: Date.UTC(2026, 11, 11, 22),
  timezone: 'Europe/Prague',
  entries: {
    e1: {
      ts: Date.UTC(2026, 11, 11, 19, 14),
      key: 'beer',
      count: 4,
      source: CONST.SESSION.ENTRY_SOURCE.PHONE,
      author_uid: 'me',
      target_uid: 'me',
      created_at: Date.UTC(2026, 11, 11, 19, 14),
    },
  },
} as unknown as DrinkingSession;

const onOpenMenu = jest.fn();
const drinkProfile = buildDrinkProfile(undefined);

function renderRow(props: Partial<DrinkingSessionOverviewProps> = {}) {
  return render(
    <DrinkingSessionOverview
      sessionId="s1"
      session={session}
      enableLongPressToEdit
      onOpenMenu={onOpenMenu}
      drinkProfile={drinkProfile}
      // eslint-disable-next-line react/jsx-props-no-spreading -- each test changes a prop or two
      {...props}
    />,
  );
}

const row = () => screen.getByTestId('session-row-s1');
const menuButton = () => screen.queryByTestId('session-row-s1-menu');
const offeredActions = () =>
  (
    row().props.accessibilityActions as Array<{name: string; label: string}>
  ).map(({label}) => label);
const choose = (actionName: string) =>
  act(() => {
    fireEvent(row(), 'accessibilityAction', {nativeEvent: {actionName}});
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockIsLeaving = false;
  mockAreSharedSessionsOn = true;
  mockConfirm = undefined;
});

describe('DrinkingSessionOverview', () => {
  it('says which session it is, not its id', () => {
    renderRow();
    expect(row().props.accessibilityLabel).toBe(
      'Advent market, 4 sessionNumbers.units:{"unitCount":4}, 20:14',
    );
  });

  it('leaves out the time of a session logged after the fact', () => {
    renderRow({session: {...session, type: CONST.SESSION.TYPES.EDIT}});
    expect(row().props.accessibilityLabel).not.toContain('20:14');
  });

  it('opens the session on a tap, and its edit screen when held', () => {
    renderRow();
    fireEvent.press(row());
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute('s1'),
    );
    fireEvent(row(), 'longPress');
    expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith('s1', session);
  });

  it('opens the summary of a running session the user is leaving', () => {
    mockIsLeaving = true;
    renderRow({session: {...session, ongoing: true}});
    // Nothing about it says it's running, and the menu waits for the server.
    expect(screen.queryByText('dayOverviewScreen.ongoing')).toBeNull();
    expect(menuButton()).toBeNull();
    fireEvent.press(row());
    expect(Navigation.navigate).toHaveBeenCalledWith(
      ROUTES.DRINKING_SESSION_SUMMARY.getRoute('s1'),
    );
    expect(DS.navigateToOngoingSessionScreen).not.toHaveBeenCalled();
  });

  it('opens the menu from its own button alone', () => {
    renderRow();
    const button = screen.getByTestId('session-row-s1-menu');
    expect(button.props.accessibilityLabel).toBe(
      'sessionMenu.openFor:{"sessionName":"Advent market"}',
    );
    fireEvent.press(button);
    expect(onOpenMenu).toHaveBeenCalledWith({sessionId: 's1', session});
    expect(Navigation.navigate).not.toHaveBeenCalled();
  });

  it('offers a screen reader what the swipe uncovers', () => {
    renderRow();
    expect(offeredActions()).toEqual(['common.edit', 'common.delete']);
    // Not as two more buttons to step over: those come with the swipe.
    expect(screen.queryByTestId('session-row-s1-swipe-edit')).toBeNull();

    choose('edit');
    expect(DS.navigateToEditSessionScreen).toHaveBeenCalledWith('s1', session);
    expect(SessionDelete.holdSessionDelete).not.toHaveBeenCalled();
    choose('delete');
    expect(SessionDelete.holdSessionDelete).toHaveBeenCalledWith('s1', session);
  });

  it('asks before a shared session is deleted, and says what that does', () => {
    const shared = {...session, shared: true as const};
    renderRow({session: shared});
    expect(mockConfirm).toBeUndefined();

    choose('delete');
    expect(SessionDelete.holdSessionDelete).not.toHaveBeenCalled();
    expect(mockConfirm).toMatchObject({
      isVisible: true,
      prompt: 'sharedSessionAdmin.deletePrompt',
    });

    act(() => mockConfirm?.onConfirm());
    expect(mockConfirm?.isVisible).toBe(false);
    expect(SessionDelete.holdSessionDelete).toHaveBeenCalledWith('s1', shared);
  });

  it('only offers the edit of one while shared sessions are off', () => {
    mockAreSharedSessionsOn = false;
    renderRow({session: {...session, shared: true}});
    expect(offeredActions()).toEqual(['common.edit']);
  });

  it('has none of it on a running session', () => {
    renderRow({session: {...session, ongoing: true}});
    expect(menuButton()).toBeNull();
    expect(offeredActions()).toEqual([]);
    expect(screen.getByText('dayOverviewScreen.ongoing')).toBeTruthy();
    fireEvent(row(), 'longPress');
    expect(DS.navigateToEditSessionScreen).not.toHaveBeenCalled();
  });

  it("is only text on a friend's session", () => {
    renderRow({readOnly: true, onOpenMenu: undefined});
    expect(screen.getByText('Advent market')).toBeTruthy();
    expect(screen.queryByTestId('session-row-s1')).toBeNull();
    expect(menuButton()).toBeNull();
  });
});
